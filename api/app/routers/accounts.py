from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app import repositories as repo
from app.auth import admin_only, current_user
from app.database import get_db
from app.exceptions import not_found
from app.models import Organization, User
from app.schemas import AdminSignup, DriverSignup, Login, OrgOut, TokenOut, UserOut
from app.services import accounts

router = APIRouter(tags=["계정 · 회사"])


@router.post("/auth/admin-signup", response_model=TokenOut, status_code=201, summary="회사 만들기 + 관리자 가입")
def admin_signup(data: AdminSignup, db: Session = Depends(get_db)):
    return accounts.signup_admin(db, data)


@router.post("/auth/signup", response_model=TokenOut, status_code=201, summary="초대 코드로 운전자 가입")
def driver_signup(data: DriverSignup, db: Session = Depends(get_db)):
    return accounts.signup_driver(db, data)


@router.post("/auth/login", response_model=TokenOut, summary="로그인 (토큰 발급)")
def login(data: Login, db: Session = Depends(get_db)):
    return accounts.login(db, data)


@router.get("/auth/me", response_model=UserOut, summary="내 정보")
def me(user: User = Depends(current_user)):
    return user


@router.delete("/auth/me", status_code=204, summary="회원 탈퇴 (본인)")
def withdraw_me(user: User = Depends(current_user), db: Session = Depends(get_db)):
    accounts.withdraw(db, user, user)
    return Response(status_code=204)


@router.get("/org", response_model=OrgOut, summary="우리 회사 (관리자에게는 초대 코드 포함)")
def my_org(user: User = Depends(current_user), db: Session = Depends(get_db)):
    org = db.get(Organization, user.org_id)
    return OrgOut(id=org.id, name=org.name, invite_code=org.invite_code if user.role == "admin" else None)


@router.post("/org/invite-code", response_model=OrgOut, summary="초대 코드 새로 만들기 (관리자)")
def rotate_code(admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    org = accounts.rotate_invite(db, admin.org_id)
    return OrgOut(id=org.id, name=org.name, invite_code=org.invite_code)


@router.get("/org/members", response_model=list[UserOut], summary="회사 구성원 (관리자)")
def members(admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    return repo.org_members(db, admin.org_id)


@router.delete("/org/members/{user_id}", status_code=204, summary="직원 삭제 (관리자)")
def remove_member(user_id: int, admin: User = Depends(admin_only), db: Session = Depends(get_db)):
    target = db.get(User, user_id)
    if target is None:
        raise not_found("구성원")
    accounts.withdraw(db, admin, target)
    return Response(status_code=204)
