"""시연용 데이터 넣기. 배포한 서버의 API를 그대로 호출한다.

사용: python scripts/seed_demo.py http://192.168.56.101/api
     (02uc 안에서 직접: python scripts/seed_demo.py http://127.0.0.1:8000)
"""
import sys

import httpx

BASE = (sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8000").rstrip("/")
PW = "demo1234"


def post(c, path, json, tok=None):
    r = c.post(BASE + path, json=json, headers={"Authorization": f"Bearer {tok}"} if tok else {})
    if r.status_code >= 400:
        sys.exit(f"{path} 실패: {r.status_code} {r.text}")
    return r.json()


with httpx.Client(timeout=10) as c:
    admin = post(c, "/auth/admin-signup", {"org_name": "유씨물류", "name": "박수민(관리자)", "email": "admin@demo.kr", "password": PW})["access_token"]
    code = c.get(BASE + "/org", headers={"Authorization": f"Bearer {admin}"}).json()["invite_code"]
    d1 = post(c, "/auth/signup", {"invite_code": code, "name": "이선협", "email": "driver1@demo.kr", "password": PW})["access_token"]
    post(c, "/auth/signup", {"invite_code": code, "name": "최명찬", "email": "driver2@demo.kr", "password": PW})

    v1 = post(c, "/vehicles", {"plate_no": "12가3456", "model": "아반떼 CN7", "odometer_km": 45000}, admin)["id"]
    post(c, "/vehicles", {"plate_no": "34나7890", "model": "쏘나타 DN8", "odometer_km": 61200}, admin)

    # 지난 운행 3건 (업무사용비율 리포트용)
    trips = [("2026-12-01T09:00:00+09:00", "2026-12-01T12:00:00+09:00", "거래처 방문", 45000, 45062, "business", "판교 거래처"),
             ("2026-12-02T18:00:00+09:00", "2026-12-02T19:00:00+09:00", "퇴근", 45062, 45080, "commute", "자택"),
             ("2026-12-03T13:00:00+09:00", "2026-12-03T15:00:00+09:00", "개인 용무", 45080, 45100, "personal", "마트")]
    for s, e, purpose, sk, ek, ptype, dest in trips:
        rid = post(c, "/reservations", {"vehicle_id": v1, "start_at": s, "end_at": e, "purpose": purpose}, d1)["id"]
        post(c, "/trips", {"vehicle_id": v1, "reservation_id": rid, "trip_date": s[:10], "start_km": sk, "end_km": ek,
                           "purpose_type": ptype, "destination": dest}, d1)

    # 정비 기록과 관리 주기
    post(c, f"/vehicles/{v1}/records", {"item": "엔진오일 교체", "serviced_on": "2026-11-10", "odometer_km": 45050, "cost_won": 68000}, d1)
    post(c, f"/vehicles/{v1}/goals", {"item": "엔진오일 교체", "interval_months": 12, "interval_km": 10000}, admin)
    post(c, f"/vehicles/{v1}/goals", {"item": "와이퍼 교체", "interval_months": 6,
                                       "base_serviced_on": "2026-05-25", "base_odometer_km": 38900}, admin)

print("시연 데이터를 넣었어요.")
print(f"  관리자   admin@demo.kr / {PW}")
print(f"  운전자1  driver1@demo.kr / {PW}")
print(f"  운전자2  driver2@demo.kr / {PW}")
print(f"  초대 코드 {code}")
