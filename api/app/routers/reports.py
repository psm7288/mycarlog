from urllib.parse import quote

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.auth import admin_only
from app.database import get_db
from app.models import User
from app.schemas import BusinessRatioRow
from app.services import reports

router = APIRouter(tags=["리포트 (관리자)"])


@router.get("/reports/business-ratio", response_model=list[BusinessRatioRow],
            summary="차량별 업무사용비율 = (일반 업무 + 출퇴근) / 총 주행거리")
def business_ratio(year: int = Query(..., ge=2000, le=2100), admin: User = Depends(admin_only),
                   db: Session = Depends(get_db)):
    return reports.business_ratio(db, admin, year)


@router.get("/reports/trip-log.csv", summary="운행기록부 CSV 내려받기 (엑셀에서 열림)")
def trip_log(vehicle_id: int, year: int = Query(..., ge=2000, le=2100), admin: User = Depends(admin_only),
             db: Session = Depends(get_db)):
    body, filename = reports.trip_log_csv(db, admin, vehicle_id, year)
    return Response(
        content=body.encode("utf-8"),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f"attachment; filename=\"trip-log.csv\"; filename*=UTF-8''{quote(filename)}"},
    )
