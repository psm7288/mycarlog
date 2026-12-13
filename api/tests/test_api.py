"""실제 PostgreSQL에 마이그레이션을 적용한 뒤 시연 시나리오대로 API를 검증한다.

실행: TEST_DATABASE_URL=postgresql+psycopg://... pytest -q
"""
import os
import subprocess
import sys
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text

ROOT = Path(__file__).resolve().parent.parent
TEST_URL = os.environ.get("TEST_DATABASE_URL")
if not TEST_URL:
    pytest.skip("TEST_DATABASE_URL 이 없어 건너뜀", allow_module_level=True)
os.environ["DATABASE_URL"] = TEST_URL

from fastapi.testclient import TestClient  # noqa: E402

from main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    eng = create_engine(TEST_URL)
    with eng.begin() as c:
        c.execute(text("DROP SCHEMA public CASCADE; CREATE SCHEMA public;"))
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=ROOT, check=True,
                   env={**os.environ, "DATABASE_URL": TEST_URL})
    with TestClient(app) as c:
        yield c


def H(tok):
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture(scope="module")
def world(client):
    a = client.post("/auth/admin-signup", json={"org_name": "유씨물류", "name": "박수민", "email": "admin@uc.kr", "password": "pass1234"})
    assert a.status_code == 201, a.text
    admin = a.json()["access_token"]
    code = client.get("/org", headers=H(admin)).json()["invite_code"]
    d1 = client.post("/auth/signup", json={"invite_code": code, "name": "이선협", "email": "d1@uc.kr", "password": "pass1234"}).json()["access_token"]
    d2 = client.post("/auth/signup", json={"invite_code": code, "name": "최명찬", "email": "d2@uc.kr", "password": "pass1234"}).json()["access_token"]
    v = client.post("/vehicles", headers=H(admin), json={"plate_no": "12가3456", "model": "아반떼 CN7", "odometer_km": 45200})
    assert v.status_code == 201, v.text
    other = client.post("/auth/admin-signup", json={"org_name": "다른회사", "name": "외부", "email": "x@other.kr", "password": "pass1234"}).json()["access_token"]
    return {"admin": admin, "d1": d1, "d2": d2, "vid": v.json()["id"], "other": other}


def test_health(client):
    assert client.get("/health").json() == {"status": "ok", "db": "ok"}


def test_auth_errors(client, world):
    assert client.get("/vehicles").json()["code"] == "UNAUTHORIZED"
    r = client.post("/auth/login", json={"email": "d1@uc.kr", "password": "wrong-pass"})
    assert r.status_code == 401 and r.json()["code"] == "INVALID_CREDENTIALS"
    r = client.post("/auth/signup", json={"invite_code": "NOPE1234", "name": "x", "email": "n@uc.kr", "password": "pass1234"})
    assert r.json()["code"] == "INVITE_NOT_FOUND"
    r = client.post("/auth/signup", json={"invite_code": "NOPE1234", "name": "x", "email": "bad", "password": "pass1234"})
    assert r.status_code == 422 and r.json()["code"] == "VALIDATION_ERROR"


def test_roles_and_org_isolation(client, world):
    # 운전자는 차량 등록 불가, 초대 코드도 안 보임
    assert client.post("/vehicles", headers=H(world["d1"]), json={"plate_no": "99허9999", "model": "K5", "odometer_km": 0}).status_code == 403
    assert client.get("/org", headers=H(world["d1"])).json()["invite_code"] is None
    # 다른 회사 관리자는 우리 차량을 볼 수 없음
    assert client.get(f"/vehicles/{world['vid']}", headers=H(world["other"])).status_code == 404
    assert client.get("/vehicles", headers=H(world["other"])).json() == []
    assert len(client.get("/org/members", headers=H(world["admin"])).json()) == 3


def test_reservation_conflict_and_trip(client, world):
    vid = world["vid"]
    r1 = client.post("/reservations", headers=H(world["d1"]), json={
        "vehicle_id": vid, "start_at": "2026-12-10T14:00:00+09:00", "end_at": "2026-12-10T17:00:00+09:00", "purpose": "거래처 방문"})
    assert r1.status_code == 201, r1.text
    # 겹치는 시간 → DB EXCLUDE 제약이 거절 → 409
    r2 = client.post("/reservations", headers=H(world["d2"]), json={
        "vehicle_id": vid, "start_at": "2026-12-10T15:00:00+09:00", "end_at": "2026-12-10T16:00:00+09:00", "purpose": "회의"})
    assert r2.status_code == 409 and r2.json()["code"] == "RESERVATION_CONFLICT"
    # 끝나는 시각에 바로 시작하는 예약은 허용 ([) 범위)
    r3 = client.post("/reservations", headers=H(world["d2"]), json={
        "vehicle_id": vid, "start_at": "2026-12-10T17:00:00+09:00", "end_at": "2026-12-10T18:00:00+09:00", "purpose": "퇴근"})
    assert r3.status_code == 201
    # 남의 예약 취소 불가, 본인 취소 후에는 그 시간 다시 예약 가능
    rid3 = r3.json()["id"]
    assert client.post(f"/reservations/{rid3}/cancel", headers=H(world["d1"])).status_code == 403
    assert client.post(f"/reservations/{rid3}/cancel", headers=H(world["d2"])).json()["status"] == "cancelled"
    assert client.post("/reservations", headers=H(world["d1"]), json={
        "vehicle_id": vid, "start_at": "2026-12-10T17:00:00+09:00", "end_at": "2026-12-10T18:00:00+09:00", "purpose": "퇴근"}).status_code == 201
    # 시간대 없는 시각은 거절
    bad = client.post("/reservations", headers=H(world["d1"]), json={
        "vehicle_id": vid, "start_at": "2026-12-11T09:00:00", "end_at": "2026-12-11T10:00:00", "purpose": "x"})
    assert bad.status_code == 422

    # 운전자는 예약 없이 운행일지 불가, 남의 예약으로도 불가
    rid1 = r1.json()["id"]
    trip = {"vehicle_id": vid, "trip_date": "2026-12-10", "start_km": 45200, "end_km": 45262, "purpose_type": "business", "destination": "판교 거래처"}
    assert client.post("/trips", headers=H(world["d1"]), json=trip).json()["code"] == "RESERVATION_REQUIRED"
    assert client.post("/trips", headers=H(world["d2"]), json={**trip, "reservation_id": rid1}).status_code == 403
    t = client.post("/trips", headers=H(world["d1"]), json={**trip, "reservation_id": rid1})
    assert t.status_code == 201 and t.json()["distance_km"] == 62
    # 한 트랜잭션: 차량 주행거리 갱신 + 예약 완료
    assert client.get(f"/vehicles/{vid}", headers=H(world["admin"])).json()["odometer_km"] == 45262
    mine = client.get("/reservations/me", headers=H(world["d1"])).json()
    assert {r["id"]: r["status"] for r in mine}[rid1] == "completed"
    # 같은 예약으로 두 번 기록 불가
    assert client.post("/trips", headers=H(world["d1"]), json={**trip, "reservation_id": rid1}).json()["code"] in ("TRIP_EXISTS", "RESERVATION_CLOSED")
    # 도착 < 출발 거절
    assert client.post("/trips", headers=H(world["admin"]), json={**trip, "start_km": 100, "end_km": 50}).status_code == 422


def test_business_ratio_and_csv(client, world):
    vid, adm = world["vid"], H(world["admin"])
    base = {"vehicle_id": vid, "trip_date": "2026-12-11", "destination": ""}
    client.post("/trips", headers=adm, json={**base, "start_km": 45262, "end_km": 45280, "purpose_type": "commute"})
    client.post("/trips", headers=adm, json={**base, "start_km": 45280, "end_km": 45300, "purpose_type": "personal", "destination": "마트"})
    rows = client.get("/reports/business-ratio?year=2026", headers=adm).json()
    row = next(r for r in rows if r["vehicle_id"] == vid)
    assert (row["total_km"], row["business_km"], row["commute_km"], row["personal_km"]) == (100, 62, 18, 20)
    assert row["business_ratio"] == 0.8
    assert client.get("/reports/business-ratio?year=2026", headers=H(world["d1"])).status_code == 403
    csv = client.get(f"/reports/trip-log.csv?vehicle_id={vid}&year=2026", headers=adm)
    assert csv.status_code == 200 and "text/csv" in csv.headers["content-type"]
    body = csv.content.decode("utf-8-sig")
    assert "12가3456" in body and "판교 거래처" in body and "80.0" in body


def test_maintenance_cycle(client, world):
    vid, adm, d1 = world["vid"], H(world["admin"]), H(world["d1"])
    # 기록이 없는 항목은 기준 시점 필수
    r = client.post(f"/vehicles/{vid}/goals", headers=adm, json={"item": "엔진오일 교체", "interval_months": 12, "interval_km": 10000})
    assert r.json()["code"] == "BASE_REQUIRED"
    g = client.post(f"/vehicles/{vid}/goals", headers=adm, json={
        "item": "엔진오일 교체", "interval_months": 12, "interval_km": 10000, "base_serviced_on": "2026-01-31", "base_odometer_km": 40000})
    assert g.status_code == 201
    gid = g.json()["id"]
    assert client.post(f"/vehicles/{vid}/goals", headers=d1, json={"item": "와이퍼 교체", "interval_months": 6}).status_code == 403
    assert client.post(f"/vehicles/{vid}/goals", headers=adm, json={"item": "와이퍼 교체"}).status_code == 422
    goals = client.get(f"/vehicles/{vid}/goals", headers=d1).json()
    assert goals[0]["next_due_on"] == "2027-01-31" and goals[0]["next_due_km"] == 50000
    # 운전자가 예정일을 정하고, 정비를 기록하면 예정일이 지워지고 다음 관리가 다시 계산됨
    assert client.put(f"/goals/{gid}/plan", headers=d1, json={"planned_on": "2026-12-20"}).json()["planned_on"] == "2026-12-20"
    rec = client.post(f"/vehicles/{vid}/records", headers=d1, json={
        "item": "엔진오일 교체", "serviced_on": "2026-12-12", "odometer_km": 45400, "cost_won": 68000})
    assert rec.status_code == 201 and rec.json()["created_by_name"] == "이선협"
    g2 = client.get(f"/vehicles/{vid}/goals", headers=d1).json()[0]
    assert g2["planned_on"] is None and g2["next_due_km"] == 55400 and g2["next_due_on"] == "2027-12-12"
    assert client.get(f"/vehicles/{vid}", headers=d1).json()["odometer_km"] == 45400
    # 남이 남긴 기록은 운전자가 못 지움, 관리자는 가능
    rid = rec.json()["id"]
    assert client.delete(f"/records/{rid}", headers=H(world["d2"])).status_code == 403
    assert client.delete(f"/records/{rid}", headers=adm).status_code == 204
    # 다른 회사는 이 관리 주기에 접근 불가
    assert client.put(f"/goals/{gid}/plan", headers=H(world["other"]), json={"planned_on": None}).status_code == 404


def test_withdraw_and_remove_member(client, world):
    vid, adm = world["vid"], H(world["admin"])
    me = lambda tok: client.get("/auth/me", headers=H(tok)).json()  # noqa: E731
    admin_id, d1_id, d2_id = me(world["admin"])["id"], me(world["d1"])["id"], me(world["d2"])["id"]
    future = client.post("/reservations", headers=H(world["d2"]), json={
        "vehicle_id": vid, "start_at": "2030-01-05T09:00:00+09:00", "end_at": "2030-01-05T10:00:00+09:00", "purpose": "미래 예약"})
    assert future.status_code == 201, future.text
    # 운전자는 다른 사람을 삭제할 수 없고, 관리자가 혼자면 본인 탈퇴 불가, 다른 회사 직원은 못 건드림
    assert client.delete(f"/org/members/{admin_id}", headers=H(world["d2"])).status_code == 403
    r = client.delete("/auth/me", headers=adm)
    assert r.status_code == 409 and r.json()["code"] == "LAST_ADMIN"
    assert client.delete(f"/org/members/{d2_id}", headers=H(world["other"])).status_code == 404
    # 본인 탈퇴: 토큰과 로그인이 막히고, 앞으로의 예약은 취소됨
    assert client.delete("/auth/me", headers=H(world["d2"])).status_code == 204
    assert client.get("/auth/me", headers=H(world["d2"])).status_code == 401
    assert client.post("/auth/login", json={"email": "d2@uc.kr", "password": "pass1234"}).status_code == 401
    rs = client.get(f"/vehicles/{vid}/reservations?start=2030-01-05T00:00:00%2B09:00&end=2030-01-06T00:00:00%2B09:00", headers=adm).json()
    assert all(x["id"] != future.json()["id"] for x in rs)
    # 같은 이메일로 다시 가입 가능
    code = client.get("/org", headers=adm).json()["invite_code"]
    again = client.post("/auth/signup", json={"invite_code": code, "name": "최명찬", "email": "d2@uc.kr", "password": "pass1234"})
    assert again.status_code == 201, again.text
    # 관리자의 직원 삭제: 지난 예약 · 운행 기록은 남고 이름에 (탈퇴) 표시
    assert client.delete(f"/org/members/{d1_id}", headers=adm).status_code == 204
    assert client.delete(f"/org/members/{d1_id}", headers=adm).status_code == 404
    past = client.get(f"/vehicles/{vid}/reservations?start=2026-12-10T00:00:00%2B09:00&end=2026-12-11T00:00:00%2B09:00", headers=adm).json()
    names_past = {x["user_name"] for x in past}
    assert "이선협 (탈퇴)" in names_past and "이선협" not in names_past
    names = sorted(m["name"] for m in client.get("/org/members", headers=adm).json())
    assert names == ["박수민", "최명찬"]
