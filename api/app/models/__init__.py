"""테이블 정의(창고 선반 배치도). 법인 차량용 8개 테이블."""
from datetime import date, datetime

from sqlalchemy import (
    BigInteger, Boolean, CheckConstraint, Date, DateTime, ForeignKey, Index, Integer, String, Text,
    UniqueConstraint, func, text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base

ROLES = ("admin", "driver")
PURPOSES = ("business", "commute", "personal")  # 일반 업무 / 출퇴근 / 비업무
ITEMS = ("엔진오일 교체", "타이어 위치 교환", "와이퍼 교체", "브레이크 패드 교체", "에어컨 필터 교체", "기타")


class Organization(Base):
    __tablename__ = "organizations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(100))
    invite_code: Mapped[str] = mapped_column(String(12), unique=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class User(Base):
    __tablename__ = "users"
    """직원. 탈퇴하면 지우지 않고 deleted_at만 채운다(운행일지 등 회사 기록 보존)."""
    __table_args__ = (
        CheckConstraint("role in ('admin','driver')", name="users_role_check"),
        # 이메일 중복은 탈퇴하지 않은 계정끼리만 검사 → 탈퇴 후 같은 이메일로 다시 가입 가능
        Index("users_email_active_key", func.lower(text("email")), unique=True,
              postgresql_where=text("deleted_at IS NULL")),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(String(50))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Vehicle(Base):
    __tablename__ = "vehicles"
    __table_args__ = (
        UniqueConstraint("org_id", "plate_no", name="vehicles_org_plate_key"),
        CheckConstraint("odometer_km >= 0", name="vehicles_odometer_check"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    org_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    plate_no: Mapped[str] = mapped_column(String(20))
    model: Mapped[str] = mapped_column(String(50))
    odometer_km: Mapped[int] = mapped_column(Integer, default=0)
    odometer_updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class Reservation(Base):
    """배차 예약. 같은 차량의 예약 시간이 겹치면 DB가 거절한다(EXCLUDE 제약)."""
    __tablename__ = "reservations"
    __table_args__ = (
        CheckConstraint("end_at > start_at", name="reservations_time_check"),
        CheckConstraint("status in ('booked','completed','cancelled')", name="reservations_status_check"),
        ExcludeConstraint(
            ("vehicle_id", "="),
            (text("tstzrange(start_at, end_at, '[)')"), "&&"),
            name="reservations_no_overlap",
            using="gist",
            where=text("status <> 'cancelled'"),
        ),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    start_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    end_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    purpose: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(10), default="booked")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class TripLog(Base):
    """운행일지. 업무용 사용거리(일반 업무 + 출퇴근) 비율 계산의 근거."""
    __tablename__ = "trip_logs"
    __table_args__ = (
        CheckConstraint("end_km >= start_km", name="trip_logs_km_check"),
        CheckConstraint("purpose_type in ('business','commute','personal')", name="trip_logs_purpose_check"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    reservation_id: Mapped[int | None] = mapped_column(
        ForeignKey("reservations.id", ondelete="SET NULL"), unique=True, nullable=True
    )
    trip_date: Mapped[date] = mapped_column(Date)
    start_km: Mapped[int] = mapped_column(Integer)
    end_km: Mapped[int] = mapped_column(Integer)
    purpose_type: Mapped[str] = mapped_column(String(10))
    destination: Mapped[str] = mapped_column(String(200), default="")
    memo: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class OdometerLog(Base):
    __tablename__ = "odometer_logs"
    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    odometer_km: Mapped[int] = mapped_column(Integer)
    recorded_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MaintenanceGoal(Base):
    """관리 주기. 다음 관리 = 마지막 정비 + 주기."""
    __tablename__ = "maintenance_goals"
    __table_args__ = (
        UniqueConstraint("vehicle_id", "item", name="maintenance_goals_vehicle_item_key"),
        CheckConstraint("interval_months is not null or interval_km is not null", name="maintenance_goals_interval_check"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    item: Mapped[str] = mapped_column(String(30))
    interval_months: Mapped[int | None] = mapped_column(Integer, nullable=True)
    interval_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    planned_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    base_serviced_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    base_odometer_km: Mapped[int | None] = mapped_column(Integer, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)


class MaintenanceRecord(Base):
    __tablename__ = "maintenance_records"
    __table_args__ = (CheckConstraint("cost_won >= 0", name="maintenance_records_cost_check"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    vehicle_id: Mapped[int] = mapped_column(ForeignKey("vehicles.id", ondelete="CASCADE"), index=True)
    item: Mapped[str] = mapped_column(String(30))
    serviced_on: Mapped[date] = mapped_column(Date)
    odometer_km: Mapped[int] = mapped_column(Integer)
    cost_won: Mapped[int] = mapped_column(Integer)
    memo: Mapped[str] = mapped_column(Text, default="")
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
