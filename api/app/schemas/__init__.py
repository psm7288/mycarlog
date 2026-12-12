"""주문서 검사원: 날짜는 YYYY-MM-DD, 금액·거리는 정수, 시각은 시간대 포함."""
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

Item = Literal["엔진오일 교체", "타이어 위치 교환", "와이퍼 교체", "브레이크 패드 교체", "에어컨 필터 교체", "기타"]
Purpose = Literal["business", "commute", "personal"]


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ---------- 인증 ----------
class AdminSignup(BaseModel):
    org_name: str = Field(min_length=1, max_length=100)
    name: str = Field(min_length=1, max_length=50)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class DriverSignup(BaseModel):
    invite_code: str = Field(min_length=4, max_length=12)
    name: str = Field(min_length=1, max_length=50)
    email: EmailStr
    password: str = Field(min_length=8, max_length=72)


class Login(BaseModel):
    email: EmailStr
    password: str


class UserOut(ORM):
    id: int
    org_id: int
    email: str
    name: str
    role: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class OrgOut(BaseModel):
    id: int
    name: str
    invite_code: str | None = None  # 관리자에게만 보여 준다


# ---------- 차량 ----------
class VehicleIn(BaseModel):
    plate_no: str = Field(min_length=2, max_length=20)
    model: str = Field(min_length=1, max_length=50)
    odometer_km: int = Field(ge=0, le=2_000_000)


class VehicleUpdate(BaseModel):
    model: str | None = Field(default=None, min_length=1, max_length=50)
    is_active: bool | None = None


class VehicleOut(ORM):
    id: int
    plate_no: str
    model: str
    odometer_km: int
    odometer_updated_at: datetime
    is_active: bool


class OdometerIn(BaseModel):
    odometer_km: int = Field(ge=0, le=2_000_000)


# ---------- 배차 예약 ----------
class ReservationIn(BaseModel):
    vehicle_id: int
    start_at: datetime
    end_at: datetime
    purpose: str = Field(min_length=1, max_length=200)

    @field_validator("start_at", "end_at")
    @classmethod
    def _aware(cls, v: datetime) -> datetime:
        if v.tzinfo is None:
            raise ValueError("시간대를 포함해야 해요 (예: 2026-12-10T14:00:00+09:00)")
        return v

    @model_validator(mode="after")
    def _order(self):
        if self.end_at <= self.start_at:
            raise ValueError("종료 시각은 시작 시각보다 뒤여야 해요")
        return self


class ReservationOut(ORM):
    id: int
    vehicle_id: int
    user_id: int
    user_name: str | None = None
    start_at: datetime
    end_at: datetime
    purpose: str
    status: str


# ---------- 운행일지 ----------
class TripIn(BaseModel):
    vehicle_id: int
    reservation_id: int | None = None
    trip_date: date
    start_km: int = Field(ge=0)
    end_km: int = Field(ge=0)
    purpose_type: Purpose
    destination: str = Field(default="", max_length=200)
    memo: str = Field(default="", max_length=1000)

    @model_validator(mode="after")
    def _km(self):
        if self.end_km < self.start_km:
            raise ValueError("도착 주행거리는 출발 주행거리보다 작을 수 없어요")
        return self


class TripOut(ORM):
    id: int
    vehicle_id: int
    user_id: int
    user_name: str | None = None
    reservation_id: int | None
    trip_date: date
    start_km: int
    end_km: int
    distance_km: int
    purpose_type: str
    destination: str
    memo: str


# ---------- 정비 ----------
class GoalIn(BaseModel):
    item: Item
    interval_months: int | None = Field(default=None, ge=1, le=120)
    interval_km: int | None = Field(default=None, ge=100, le=200_000)
    base_serviced_on: date | None = None
    base_odometer_km: int | None = Field(default=None, ge=0)
    is_active: bool = True

    @model_validator(mode="after")
    def _one(self):
        if self.interval_months is None and self.interval_km is None:
            raise ValueError("주기는 개월이나 km 중 하나 이상 입력해야 해요")
        return self


class GoalPlan(BaseModel):
    planned_on: date | None


class GoalOut(ORM):
    id: int
    vehicle_id: int
    item: str
    interval_months: int | None
    interval_km: int | None
    planned_on: date | None
    is_active: bool
    last_serviced_on: date | None = None
    last_odometer_km: int | None = None
    next_due_on: date | None = None
    next_due_km: int | None = None


class RecordIn(BaseModel):
    item: Item
    serviced_on: date
    odometer_km: int = Field(ge=0)
    cost_won: int = Field(ge=0)
    memo: str = Field(default="", max_length=1000)


class RecordOut(ORM):
    id: int
    vehicle_id: int
    item: str
    serviced_on: date
    odometer_km: int
    cost_won: int
    memo: str
    created_by: int | None
    created_by_name: str | None = None


# ---------- 리포트 ----------
class BusinessRatioRow(BaseModel):
    vehicle_id: int
    plate_no: str
    model: str
    trips: int
    total_km: int
    business_km: int
    commute_km: int
    personal_km: int
    business_ratio: float  # (일반 업무 + 출퇴근) / 총 주행거리
