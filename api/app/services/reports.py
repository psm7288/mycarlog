"""관리자 리포트: 업무사용비율과 운행기록부 CSV."""
import csv
import io
from datetime import date

from sqlalchemy.orm import Session

from app import repositories as repo
from app.models import User
from app.schemas import BusinessRatioRow
from app.services.fleet import get_vehicle

PURPOSE_KO = {"business": "일반 업무용", "commute": "출퇴근용", "personal": "비업무용"}


def year_range(year: int) -> tuple[date, date]:
    return date(year, 1, 1), date(year + 1, 1, 1)


def business_ratio(db: Session, admin: User, year: int) -> list[BusinessRatioRow]:
    start, end = year_range(year)
    rows = []
    for r in repo.business_ratio(db, admin.org_id, start, end):
        used = r.business_km + r.commute_km
        rows.append(BusinessRatioRow(
            vehicle_id=r.id, plate_no=r.plate_no, model=r.model, trips=r.trips,
            total_km=r.total_km, business_km=r.business_km, commute_km=r.commute_km,
            personal_km=r.personal_km,
            business_ratio=round(used / r.total_km, 4) if r.total_km else 0.0,
        ))
    return rows


def trip_log_csv(db: Session, admin: User, vehicle_id: int, year: int) -> tuple[str, str]:
    """국세청 업무용승용차 운행기록부 항목 순서에 맞춘 CSV (엑셀에서 한글이 깨지지 않도록 BOM 포함)."""
    v = get_vehicle(db, admin, vehicle_id)
    start, end = year_range(year)
    buf = io.StringIO()
    buf.write("﻿")
    w = csv.writer(buf)
    w.writerow(["차종", v.model, "자동차등록번호", v.plate_no, "과세기간", f"{year}-01-01 ~ {year}-12-31"])
    w.writerow(["사용일자", "사용자", "주행 전 계기판 거리(km)", "주행 후 계기판 거리(km)", "주행거리(km)",
                "출퇴근용(km)", "일반 업무용(km)", "비고"])
    total = used = 0
    for t, name in repo.trips_for_vehicle(db, v.id, start, end):
        d = t.end_km - t.start_km
        total += d
        commute = d if t.purpose_type == "commute" else 0
        business = d if t.purpose_type == "business" else 0
        used += commute + business
        note = " ".join(x for x in [PURPOSE_KO[t.purpose_type] if t.purpose_type == "personal" else "", t.destination] if x)
        w.writerow([t.trip_date.isoformat(), name, t.start_km, t.end_km, d, commute, business, note])
    w.writerow([])
    w.writerow(["과세기간 총주행거리(km)", total, "업무용 사용거리(km)", used,
                "업무사용비율(%)", f"{(used / total * 100) if total else 0:.1f}"])
    return buf.getvalue(), f"trip-log-{v.plate_no}-{year}.csv"
