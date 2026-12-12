"""관리 주기와 정비 기록. 다음 관리 = 마지막 정비 + 주기 (판정 색상은 앱이 한다)."""
from calendar import monthrange
from datetime import date

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import repositories as repo
from app.exceptions import AppError, not_found
from app.models import MaintenanceGoal, MaintenanceRecord, User
from app.schemas import GoalIn, GoalOut, RecordIn
from app.services.fleet import bump_odometer, get_vehicle


def add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(d.day, monthrange(y, m)[1]))


def goals_with_due(db: Session, user: User, vehicle_id: int) -> list[GoalOut]:
    get_vehicle(db, user, vehicle_id)
    last = repo.last_records_by_item(db, vehicle_id)
    out = []
    for g in repo.goals_for_vehicle(db, vehicle_id):
        rec = last.get(g.item)
        base_on = rec.serviced_on if rec else g.base_serviced_on
        base_km = rec.odometer_km if rec else g.base_odometer_km
        o = GoalOut.model_validate(g)
        o.last_serviced_on, o.last_odometer_km = base_on, base_km
        if base_on and g.interval_months:
            o.next_due_on = add_months(base_on, g.interval_months)
        if base_km is not None and g.interval_km:
            o.next_due_km = base_km + g.interval_km
        out.append(o)
    return out


def upsert_goal(db: Session, admin: User, vehicle_id: int, data: GoalIn, goal_id: int | None = None) -> MaintenanceGoal:
    get_vehicle(db, admin, vehicle_id)
    has_record = data.item in repo.last_records_by_item(db, vehicle_id)
    if not has_record and (data.base_serviced_on is None or data.base_odometer_km is None):
        raise AppError(422, "BASE_REQUIRED", "정비 기록이 없는 항목은 마지막 정비일과 당시 주행거리를 입력해 주세요.")
    g = db.get(MaintenanceGoal, goal_id) if goal_id else MaintenanceGoal(vehicle_id=vehicle_id)
    if g is None or g.vehicle_id != vehicle_id:
        raise not_found("관리 주기")
    for k, val in data.model_dump().items():
        setattr(g, k, val)
    db.add(g)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "GOAL_EXISTS", "이 항목의 관리 주기가 이미 있어요.")
    return g


def find_goal(db: Session, user: User, goal_id: int) -> MaintenanceGoal:
    g = db.get(MaintenanceGoal, goal_id)
    if g is None:
        raise not_found("관리 주기")
    get_vehicle(db, user, g.vehicle_id)  # 같은 회사인지 확인
    return g


def set_plan(db: Session, user: User, goal_id: int, planned_on: date | None) -> MaintenanceGoal:
    g = find_goal(db, user, goal_id)
    g.planned_on = planned_on
    db.commit()
    return g


def delete_goal(db: Session, admin: User, goal_id: int) -> None:
    db.delete(find_goal(db, admin, goal_id))
    db.commit()


def create_record(db: Session, user: User, vehicle_id: int, data: RecordIn) -> MaintenanceRecord:
    v = get_vehicle(db, user, vehicle_id)
    rec = MaintenanceRecord(vehicle_id=v.id, created_by=user.id, **data.model_dump())
    db.add(rec)
    db.flush()
    # 가장 최근 정비라면 예정일을 지운다 (다음 관리는 이 기록 기준으로 다시 계산됨)
    latest = repo.last_records_by_item(db, v.id).get(rec.item)
    if latest is not None and latest.id == rec.id:
        for g in repo.goals_for_vehicle(db, v.id):
            if g.item == rec.item:
                g.planned_on = None
    bump_odometer(db, v, data.odometer_km, user)
    db.commit()
    return rec


def delete_record(db: Session, user: User, record_id: int) -> None:
    rec = db.get(MaintenanceRecord, record_id)
    if rec is None:
        raise not_found("정비 기록")
    get_vehicle(db, user, rec.vehicle_id)
    if user.role != "admin" and rec.created_by != user.id:
        raise AppError(403, "FORBIDDEN", "본인이 남긴 기록만 지울 수 있어요.")
    db.delete(rec)
    db.commit()
