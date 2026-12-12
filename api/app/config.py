"""설정값. 비밀번호와 키는 코드가 아니라 .env(또는 환경변수)에서 읽는다."""
import os
from pathlib import Path


def _load_dotenv(path: Path) -> None:
    if not path.exists():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_dotenv(Path(__file__).resolve().parent.parent / ".env")


class Settings:
    database_url: str = os.environ.get(
        "DATABASE_URL", "postgresql+psycopg://uc01:change-me@192.168.56.103:5432/fastapidb"
    )
    jwt_secret: str = os.environ.get("JWT_SECRET", "dev-only-secret-change-me")
    jwt_minutes: int = int(os.environ.get("JWT_MINUTES", "720"))
    timezone: str = os.environ.get("APP_TIMEZONE", "Asia/Seoul")


settings = Settings()
