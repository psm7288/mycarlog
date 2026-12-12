"""주방장: 차량·배차·운행일지 규칙.

- 같은 회사 차량만 다룬다 (다른 회사 차량 번호로 요청해도 404).
- 배차 시간이 겹치면 DB의 EXCLUDE 제약이 거절하고, 여기서 409로 바꿔 알린다.
- 운행일지를 저장하면 차량 주행거리·주행거리 이력·예약 상태를 한 트랜잭션으로 함께 바꾼다.
"""
from datetime import datetime, timezone

from psycopg import errors as pg
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import repositories as repo
from app.exceptions import AppError, forbidden, not_found
from app.models import OdometerLog, Reservation, TripLog, User, Vehicle
from app.schemas import ReservationIn, TripIn, VehicleIn, VehicleUpdate


def get_vehicle(db: Session, user: User, vehicle_id: int) -> Vehicle:
    v = repo.org_vehicle(db, user.org_id, vehicle_id)
    if v is None:
        raise not_found("차량")
    return v


def create_vehicle(db: Session, admin: User, data: VehicleIn) -> Vehicle:
    v = Vehicle(org_id=admin.org_id, plate_no=data.plate_no.strip(), model=data.model,
                odometer_km=data.odometer_km)
    db.add(v)
    try:
        db.flush()
        db.add(OdometerLog(vehicle_id=v.id, odometer_km=data.odometer_km, recorded_by=admin.id))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "PLATE_TAKEN", "이미 등록된 차량 번호예요.")
    return v


def update_vehicle(db: Session, admin: User, vehicle_id: int, data: VehicleUpdate) -> Vehicle:
    v = get_vehicle(db, admin, vehicle_id)
    if data.model is not None:
        v.model = data.model
    if data.is_active is not None:
        v.is_active = data.is_active
    db.commit()
    return v


def bump_odometer(db: Session, v: Vehicle, km: int, user: User) -> bool:
    """주행거리가 늘었을 때만 차량 값과 이력을 함께 갱신한다 (commit은 호출한 쪽에서)."""
    if km <= v.odometer_km:
        return False
    v.odometer_km = km
    v.odometer_updated_at = datetime.now(timezone.utc)
    db.add(OdometerLog(vehicle_id=v.id, odometer_km=km, recorded_by=user.id))
    return True


def set_odometer(db: Session, user: User, vehicle_id: int, km: int) -> Vehicle:
    v = get_vehicle(db, user, vehicle_id)
    if km <= v.odometer_km:
        raise AppError(422, "ODOMETER_NOT_INCREASED", f"현재 기록({v.odometer_km:,} km)보다 큰 값을 입력해 주세요.")
    bump_odometer(db, v, km, user)
    db.commit()
    return v


# ---------- 배차 예약 ----------
def create_reservation(db: Session, user: User, data: ReservationIn) -> Reservation:
    v = get_vehicle(db, user, data.vehicle_id)
    if not v.is_active:
        raise AppError(422, "VEHICLE_INACTIVE", "운행 중지된 차량이에요.")
    r = Reservation(vehicle_id=v.id, user_id=user.id, start_at=data.start_at, end_at=data.end_at,
                    purpose=data.purpose, status="booked")
    db.add(r)
    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        if isinstance(e.orig, pg.ExclusionViolation):
            raise AppError(409, "RESERVATION_CONFLICT", "이미 예약된 시간이에요. 다른 시간이나 차량을 골라 주세요.")
        raise
    return r


def cancel_reservation(db: Session, user: User, reservation_id: int) -> Reservation:
    r = db.get(Reservation, reservation_id)
    if r is None or repo.org_vehicle(db, user.org_id, r.vehicle_id) is None:
        raise not_found("예약")
    if user.role != "admin" and r.user_id != user.id:
        raise forbidden("본인 예약만 취소할 수 있어요.")
    if r.status != "booked":
        raise AppError(422, "RESERVATION_CLOSED", "이미 끝났거나 취소된 예약이에요.")
    r.status = "cancelled"
    db.commit()
    return r


# ---------- 운행일지 ----------
def create_trip(db: Session, user: User, data: TripIn) -> TripLog:
    v = get_vehicle(db, user, data.vehicle_id)
    r = None
    if data.reservation_id is not None:
        r = db.get(Reservation, data.reservation_id)
        if r is None or r.vehicle_id != v.id:
            raise not_found("예약")
        if user.role != "admin" and r.user_id != user.id:
            raise forbidden("본인 예약의 운행만 기록할 수 있어요.")
        if r.status == "cancelled":
            raise AppError(422, "RESERVATION_CLOSED", "취소된 예약이에요.")
    elif user.role != "admin":
        raise AppError(422, "RESERVATION_REQUIRED", "운전자는 배차 예약을 골라 운행을 기록해야 해요.")

    trip = TripLog(vehicle_id=v.id, user_id=r.user_id if r else user.id, reservation_id=data.reservation_id,
                   trip_date=data.trip_date, start_km=data.start_km, end_km=data.end_km,
                   purpose_type=data.purpose_type, destination=data.destination, memo=data.memo)
    db.add(trip)
    bump_odometer(db, v, data.end_km, user)
    if r is not None:
        r.status = "completed"
    try:
        db.commit()  # 운행일지 + 차량 주행거리 + 주행거리 이력 + 예약 상태: 전부 성공 또는 전부 취소
    except IntegrityError:
        db.rollback()
        raise AppError(409, "TRIP_EXISTS", "이 예약의 운행일지는 이미 있어요.")
    return trip
