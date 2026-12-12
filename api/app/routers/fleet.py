from datetime import date, datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app import repositories as repo
from app.auth import admin_only, current_user
from app.database import get_db
from app.models import User
from app.schemas import (
    OdometerIn, ReservationIn, ReservationOut, TripIn, TripOut, VehicleIn, VehicleOut, VehicleUpdate,
)
from app.services import fleet

router = APIRouter()


# ---------- 차량 ----------
@router.get("/vehicles", response_model=list[VehicleOut], tags=["차량"], summary="회사 차량 목록")
def list_vehicles(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return repo.org_vehicles(db, user.org_id)


@router.post("/vehicles", response_model=VehicleOut, status_code=201, tags=["차량"], summary="차량 등록 (관리자)")
def add_vehicle(data: VehicleIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    return fleet.create_vehicle(db, admin, data)


@router.get("/vehicles/{vehicle_id}", response_model=VehicleOut, tags=["차량"])
def get_vehicle(vehicle_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return fleet.get_vehicle(db, user, vehicle_id)


@router.put("/vehicles/{vehicle_id}", response_model=VehicleOut, tags=["차량"], summary="차량 수정 (관리자)")
def update_vehicle(vehicle_id: int, data: VehicleUpdate, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    return fleet.update_vehicle(db, admin, vehicle_id, data)


@router.post("/vehicles/{vehicle_id}/odometer", response_model=VehicleOut, tags=["차량"], summary="주행거리 입력")
def odometer(vehicle_id: int, data: OdometerIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return fleet.set_odometer(db, user, vehicle_id, data.odometer_km)


# ---------- 배차 예약 ----------
def _res_out(rows) -> list[ReservationOut]:
    out = []
    for r, name in rows:
        o = ReservationOut.model_validate(r)
        o.user_name = name
        out.append(o)
    return out


@router.get("/vehicles/{vehicle_id}/reservations", response_model=list[ReservationOut], tags=["배차 예약"],
            summary="차량의 예약 현황 (기간 지정 가능)")
def vehicle_reservations(
    vehicle_id: int,
    start: datetime | None = Query(None, description="이 시각 이후와 겹치는 예약"),
    end: datetime | None = Query(None, description="이 시각 이전과 겹치는 예약"),
    user: User = Depends(current_user), db: Session = Depends(get_db),
):
    fleet.get_vehicle(db, user, vehicle_id)
    return _res_out(repo.reservations_for_vehicle(db, vehicle_id, start, end))


@router.post("/reservations", response_model=ReservationOut, status_code=201, tags=["배차 예약"],
             summary="배차 예약 (시간이 겹치면 409 RESERVATION_CONFLICT)")
def reserve(data: ReservationIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    r = fleet.create_reservation(db, user, data)
    o = ReservationOut.model_validate(r)
    o.user_name = user.name
    return o


@router.get("/reservations/me", response_model=list[ReservationOut], tags=["배차 예약"], summary="내 예약")
def my_reservations(user: User = Depends(current_user), db: Session = Depends(get_db)):
    return _res_out(repo.reservations_for_user(db, user.id))


@router.post("/reservations/{reservation_id}/cancel", response_model=ReservationOut, tags=["배차 예약"],
             summary="예약 취소 (본인 또는 관리자)")
def cancel(reservation_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return fleet.cancel_reservation(db, user, reservation_id)


# ---------- 운행일지 ----------
def _trip_out(t, name) -> TripOut:
    o = TripOut.model_validate({**{c: getattr(t, c) for c in (
        "id", "vehicle_id", "user_id", "reservation_id", "trip_date", "start_km", "end_km",
        "purpose_type", "destination", "memo")}, "distance_km": t.end_km - t.start_km})
    o.user_name = name
    return o


@router.post("/trips", response_model=TripOut, status_code=201, tags=["운행일지"],
             summary="운행일지 기록 (차량 주행거리·예약 상태를 함께 갱신)")
def add_trip(data: TripIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    t = fleet.create_trip(db, user, data)
    return _trip_out(t, db.get(User, t.user_id).name)


@router.get("/vehicles/{vehicle_id}/trips", response_model=list[TripOut], tags=["운행일지"], summary="차량 운행일지 (월별)")
def vehicle_trips(
    vehicle_id: int,
    year: int = Query(..., ge=2000, le=2100),
    month: int = Query(..., ge=1, le=12),
    user: User = Depends(current_user), db: Session = Depends(get_db),
):
    fleet.get_vehicle(db, user, vehicle_id)
    start = date(year, month, 1)
    end = date(year + (month == 12), month % 12 + 1, 1)
    return [_trip_out(t, n) for t, n in repo.trips_for_vehicle(db, vehicle_id, start, end)]
