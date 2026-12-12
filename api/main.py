"""마이카로그 법인 차량 API (02uc WAS).

01uc Apache가 /api/* 를 이 서버로 넘길 때 /api 를 떼고 넘기므로 라우트에는 /api 를 붙이지 않는다.
실행: uvicorn main:app --host 0.0.0.0 --port 8000
"""
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app import exceptions
from app.database import engine
from app.routers import accounts, fleet, maintenance, reports

app = FastAPI(
    title="마이카로그 법인 차량 API",
    version="2.0.0",
    description="회사 차량의 배차 예약, 운행일지, 정비 관리를 함께 쓰는 서버. 모든 요청에 Authorization: Bearer <토큰>.",
)
# 01uc를 거쳐 /api/docs 로 볼 때는 uvicorn을 --root-path /api 로 실행한다 (deploy/mycarlog-api.service).
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
exceptions.register(app)

for r in (accounts.router, fleet.router, maintenance.router, reports.router):
    app.include_router(r)


@app.get("/health", tags=["상태"], summary="서버와 DB 연결 확인")
def health():
    with engine.connect() as conn:
        conn.execute(text("select 1"))
    return {"status": "ok", "db": "ok"}
