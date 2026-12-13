"""회원카드(토큰) 발급과 확인. 비밀번호는 bcrypt 해시로만 저장한다."""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.exceptions import AppError, forbidden
from app.models import User

_bearer = HTTPBearer(auto_error=False)


def hash_password(raw: str) -> str:
    return bcrypt.hashpw(raw.encode(), bcrypt.gensalt()).decode()


def verify_password(raw: str, hashed: str) -> bool:
    return bcrypt.checkpw(raw.encode(), hashed.encode())


def issue_token(user: User) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user.id), "org": user.org_id, "role": user.role,
        "iat": now, "exp": now + timedelta(minutes=settings.jwt_minutes),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm="HS256")


def current_user(
    cred: HTTPAuthorizationCredentials | None = Depends(_bearer), db: Session = Depends(get_db)
) -> User:
    if cred is None:
        raise AppError(401, "UNAUTHORIZED", "로그인이 필요해요.")
    try:
        payload = jwt.decode(cred.credentials, settings.jwt_secret, algorithms=["HS256"])
    except jwt.ExpiredSignatureError:
        raise AppError(401, "TOKEN_EXPIRED", "로그인이 만료됐어요. 다시 로그인해 주세요.")
    except jwt.PyJWTError:
        raise AppError(401, "UNAUTHORIZED", "토큰이 올바르지 않아요.")
    user = db.get(User, int(payload["sub"]))
    if user is None or user.deleted_at is not None:
        raise AppError(401, "UNAUTHORIZED", "탈퇴했거나 삭제된 계정이에요.")
    return user


def admin_only(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise forbidden("관리자만 할 수 있어요.")
    return user
