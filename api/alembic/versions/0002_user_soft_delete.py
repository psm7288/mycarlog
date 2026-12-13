"""직원 탈퇴(소프트 삭제): users.deleted_at 추가, 이메일 중복은 탈퇴 안 한 계정끼리만

user soft delete

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-14 01:30:00
"""
from alembic import op
import sqlalchemy as sa

revision = '0002'
down_revision = '0001'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('deleted_at', sa.DateTime(timezone=True), nullable=True))
    # 기존: email 전체 UNIQUE → 탈퇴한 사람의 이메일로 다시 가입할 수 없음
    op.drop_constraint('users_email_key', 'users', type_='unique')
    op.create_index('users_email_active_key', 'users', [sa.text('lower(email)')], unique=True,
                    postgresql_where=sa.text('deleted_at IS NULL'))


def downgrade() -> None:
    op.drop_index('users_email_active_key', table_name='users')
    op.create_unique_constraint('users_email_key', 'users', ['email'])
    op.drop_column('users', 'deleted_at')
