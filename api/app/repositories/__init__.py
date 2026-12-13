"""창고 담당: DB 조회와 집계 SQL. 규칙 판단은 services가 한다."""
from datetime import date, datetime

from sqlalchemy import case, func, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session

from app.models import (
    MaintenanceGoal, MaintenanceRecord, Organization, Reservation, TripLog, User, Vehicle,
)

# 기록에 보여 줄 이름: 탈퇴한 직원은 "이름 (탈퇴)"
_NAME = case((User.deleted_at.is_(None), User.name), else_=User.name + " (탈퇴)").label("name")


def org_vehicle(db: Session, org_id: int, vehicle_id: int) -> Vehicle | None:
    return db.scalar(select(Vehicle).where(Vehicle.id == vehicle_id, Vehicle.org_id == org_id))


def org_vehicles(db: Session, org_id: int) -> list[Vehicle]:
    return list(db.scalars(select(Vehicle).where(Vehicle.org_id == org_id).order_by(Vehicle.plate_no)))


def org_by_code(db: Session, code: str) -> Organization | None:
    return db.scalar(select(Organization).where(Organization.invite_code == code.upper()))


def user_by_email(db: Session, email: str) -> User | None:
    return db.scalar(select(User).where(func.lower(User.email) == email.lower(), User.deleted_at.is_(None)))


def org_members(db: Session, org_id: int) -> list[User]:
    return list(db.scalars(
        select(User).where(User.org_id == org_id, User.deleted_at.is_(None)).order_by(User.role, User.name)))


def active_admin_count(db: Session, org_id: int) -> int:
    return db.scalar(select(func.count()).select_from(User).where(
        User.org_id == org_id, User.role == "admin", User.deleted_at.is_(None))) or 0


def reservations_for_vehicle(db: Session, vehicle_id: int, start: datetime | None, end: datetime | None):
    q = (
        select(Reservation, _NAME)
        .join(User, User.id == Reservation.user_id)
        .where(Reservation.vehicle_id == vehicle_id, Reservation.status != "cancelled")
    )
    if start:
        q = q.where(Reservation.end_at > start)
    if end:
        q = q.where(Reservation.start_at < end)
    return db.execute(q.order_by(Reservation.start_at)).all()


def reservations_for_user(db: Session, user_id: int):
    q = (
        select(Reservation, _NAME)
        .join(User, User.id == Reservation.user_id)
        .where(Reservation.user_id == user_id)
        .order_by(Reservation.start_at.desc())
    )
    return db.execute(q).all()


def trips_for_vehicle(db: Session, vehicle_id: int, start: date, end: date):
    q = (
        select(TripLog, _NAME)
        .join(User, User.id == TripLog.user_id)
        .where(TripLog.vehicle_id == vehicle_id, TripLog.trip_date >= start, TripLog.trip_date < end)
        .order_by(TripLog.trip_date, TripLog.start_km)
    )
    return db.execute(q).all()


def last_records_by_item(db: Session, vehicle_id: int) -> dict[str, MaintenanceRecord]:
    """항목별 가장 최근 정비 기록 (DISTINCT ON)."""
    q = (
        select(MaintenanceRecord)
        .where(MaintenanceRecord.vehicle_id == vehicle_id)
        .ext(distinct_on(MaintenanceRecord.item))
        .order_by(MaintenanceRecord.item, MaintenanceRecord.serviced_on.desc(), MaintenanceRecord.odometer_km.desc())
    )
    return {r.item: r for r in db.scalars(q)}


def goals_for_vehicle(db: Session, vehicle_id: int) -> list[MaintenanceGoal]:
    return list(db.scalars(select(MaintenanceGoal).where(MaintenanceGoal.vehicle_id == vehicle_id).order_by(MaintenanceGoal.item)))


def records_for_vehicle(db: Session, vehicle_id: int):
    q = (
        select(MaintenanceRecord, _NAME)
        .outerjoin(User, User.id == MaintenanceRecord.created_by)
        .where(MaintenanceRecord.vehicle_id == vehicle_id)
        .order_by(MaintenanceRecord.serviced_on.desc(), MaintenanceRecord.id.desc())
    )
    return db.execute(q).all()


def business_ratio(db: Session, org_id: int, start: date, end: date):
    """차량별 운행거리 집계. 업무용 사용거리 = 일반 업무 + 출퇴근."""
    dist = TripLog.end_km - TripLog.start_km
    km = lambda p: func.coalesce(func.sum(case((TripLog.purpose_type == p, dist), else_=0)), 0)  # noqa: E731
    q = (
        select(
            Vehicle.id, Vehicle.plate_no, Vehicle.model,
            func.count(TripLog.id).label("trips"),
            func.coalesce(func.sum(dist), 0).label("total_km"),
            km("business").label("business_km"),
            km("commute").label("commute_km"),
            km("personal").label("personal_km"),
        )
        .select_from(Vehicle)
        .outerjoin(
            TripLog,
            (TripLog.vehicle_id == Vehicle.id) & (TripLog.trip_date >= start) & (TripLog.trip_date < end),
        )
        .where(Vehicle.org_id == org_id)
        .group_by(Vehicle.id)
        .order_by(Vehicle.plate_no)
    )
    return db.execute(q).all()
