from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app import repositories as repo
from app.auth import admin_only, current_user
from app.database import get_db
from app.models import User
from app.schemas import GoalIn, GoalOut, GoalPlan, RecordIn, RecordOut
from app.services import maintenance as svc
from app.services.fleet import get_vehicle

router = APIRouter(tags=["정비 · 관리 주기"])


@router.get("/vehicles/{vehicle_id}/goals", response_model=list[GoalOut],
            summary="관리 주기 + 마지막 정비 + 다음 관리 (상태 색상 판정은 앱)")
def goals(vehicle_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return svc.goals_with_due(db, user, vehicle_id)


@router.post("/vehicles/{vehicle_id}/goals", response_model=GoalOut, status_code=201, summary="관리 주기 등록 (관리자)")
def add_goal(vehicle_id: int, data: GoalIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    return svc.upsert_goal(db, admin, vehicle_id, data)


@router.put("/goals/{goal_id}", response_model=GoalOut, summary="관리 주기 수정 (관리자)")
def edit_goal(goal_id: int, data: GoalIn, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    g = svc.find_goal(db, admin, goal_id)
    return svc.upsert_goal(db, admin, g.vehicle_id, data, goal_id)


@router.put("/goals/{goal_id}/plan", response_model=GoalOut, summary="정비 예정일 정하기 / 지우기 (null)")
def plan(goal_id: int, data: GoalPlan, user: User = Depends(current_user), db: Session = Depends(get_db)):
    return svc.set_plan(db, user, goal_id, data.planned_on)


@router.delete("/goals/{goal_id}", status_code=204, summary="관리 주기 삭제 (관리자)")
def remove_goal(goal_id: int, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    svc.delete_goal(db, admin, goal_id)
    return Response(status_code=204)


@router.get("/vehicles/{vehicle_id}/records", response_model=list[RecordOut], summary="정비 기록 (기록자 포함)")
def records(vehicle_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    get_vehicle(db, user, vehicle_id)
    out = []
    for r, name in repo.records_for_vehicle(db, vehicle_id):
        o = RecordOut.model_validate(r)
        o.created_by_name = name
        out.append(o)
    return out


@router.post("/vehicles/{vehicle_id}/records", response_model=RecordOut, status_code=201,
             summary="정비 기록 (예정일 해제 · 주행거리 갱신을 함께)")
def add_record(vehicle_id: int, data: RecordIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    r = svc.create_record(db, user, vehicle_id, data)
    o = RecordOut.model_validate(r)
    o.created_by_name = user.name
    return o


@router.delete("/records/{record_id}", status_code=204, summary="정비 기록 삭제 (본인 또는 관리자)")
def remove_record(record_id: int, user: User = Depends(current_user), db: Session = Depends(get_db)):
    svc.delete_record(db, user, record_id)
    return Response(status_code=204)
