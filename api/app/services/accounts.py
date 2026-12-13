"""가입·로그인. 관리자가 회사를 만들고, 운전자는 초대 코드로 들어온다."""
import secrets
from datetime import datetime, timezone

from sqlalchemy import update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import repositories as repo
from app.auth import hash_password, issue_token, verify_password
from app.exceptions import AppError, forbidden, not_found
from app.models import Organization, Reservation, User
from app.schemas import AdminSignup, DriverSignup, Login

_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # 헷갈리는 0/O, 1/I 제외


def new_invite_code() -> str:
    return "".join(secrets.choice(_ALPHABET) for _ in range(8))


def _check_email(db: Session, email: str) -> None:
    if repo.user_by_email(db, email):
        raise AppError(409, "EMAIL_TAKEN", "이미 가입된 이메일이에요.")


def signup_admin(db: Session, data: AdminSignup) -> dict:
    _check_email(db, data.email)
    org = Organization(name=data.org_name, invite_code=new_invite_code())
    db.add(org)
    db.flush()
    user = User(org_id=org.id, email=data.email.lower(), name=data.name,
                password_hash=hash_password(data.password), role="admin")
    db.add(user)
    _commit(db)
    return {"access_token": issue_token(user), "user": user}


def signup_driver(db: Session, data: DriverSignup) -> dict:
    org = repo.org_by_code(db, data.invite_code)
    if org is None:
        raise AppError(404, "INVITE_NOT_FOUND", "초대 코드가 올바르지 않아요.")
    _check_email(db, data.email)
    user = User(org_id=org.id, email=data.email.lower(), name=data.name,
                password_hash=hash_password(data.password), role="driver")
    db.add(user)
    _commit(db)
    return {"access_token": issue_token(user), "user": user}


def login(db: Session, data: Login) -> dict:
    user = repo.user_by_email(db, data.email)
    if user is None or not verify_password(data.password, user.password_hash):
        raise AppError(401, "INVALID_CREDENTIALS", "이메일이나 비밀번호가 틀렸어요.")
    return {"access_token": issue_token(user), "user": user}


def withdraw(db: Session, actor: User, target: User) -> None:
    """탈퇴 처리(본인 탈퇴 · 관리자의 직원 삭제 공통).
    행을 지우지 않고 deleted_at만 채운다. 앞으로 남은 예약은 취소하고, 지난 기록은 그대로 둔다."""
    if target.org_id != actor.org_id or target.deleted_at is not None:
        raise not_found("구성원")
    if actor.id != target.id and actor.role != "admin":
        raise forbidden("관리자만 다른 직원을 삭제할 수 있어요.")
    if target.role == "admin" and repo.active_admin_count(db, target.org_id) <= 1:
        raise AppError(409, "LAST_ADMIN", "회사에 관리자가 한 명뿐이라 탈퇴할 수 없어요.")
    now = datetime.now(timezone.utc)
    db.execute(
        update(Reservation)
        .where(Reservation.user_id == target.id, Reservation.status == "booked", Reservation.start_at > now)
        .values(status="cancelled")
    )
    target.deleted_at = now
    db.commit()


def rotate_invite(db: Session, org_id: int) -> Organization:
    org = db.get(Organization, org_id)
    org.invite_code = new_invite_code()
    _commit(db)
    return org


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "CONFLICT", "이미 있는 값과 겹쳐요. 다시 시도해 주세요.")
