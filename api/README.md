# 마이카로그 법인 차량 API

회사 차량을 여러 직원이 함께 쓰는 서버입니다. 배차 예약, 운행일지(업무사용비율), 정비 관리를 FastAPI + PostgreSQL로 처리합니다.

```
앱 → 01uc Apache :80 /api/* → 02uc FastAPI :8000 → 03uc PostgreSQL :5432 (DB mycarlog)
```

## 서버가 필요한 이유 (교수님 피드백 대응)

| 기능 | 서버가 하는 일 |
| --- | --- |
| 회사·역할 | 관리자/운전자 권한, 다른 회사 데이터 차단 (모든 조회에 org_id 조건) |
| 배차 예약 | 같은 차량의 시간이 겹치면 DB가 거절 (`EXCLUDE USING gist`, 409 `RESERVATION_CONFLICT`) |
| 운행일지 | 일지 + 차량 주행거리 + 주행거리 이력 + 예약 완료를 한 트랜잭션으로 저장 |
| 리포트 | 차량별 업무사용비율 집계 SQL, 운행기록부 CSV 내려받기 |
| 정비 | 관리 주기 + 항목별 마지막 정비(DISTINCT ON)로 다음 관리 계산, 기록자 표시 |

## 코드 구조 (기존 02uc 구조와 같음)

| 폴더 | 역할 |
| --- | --- |
| `app/routers` | 주문 접수: URL과 담당 서비스 연결 (28개 API, 자세한 목록은 `app/README.md`) |
| `app/schemas` | 주문서 검사: 날짜 형식, 정수, 시간대 포함 시각 |
| `app/auth` | bcrypt 비밀번호 해시, JWT 토큰, 관리자 전용 검사 |
| `app/services` | 규칙: 권한, 예약 충돌, 트랜잭션 |
| `app/repositories` | DB 조회와 집계 SQL |
| `app/models` | 8개 테이블 정의 |
| `app/exceptions` | 오류를 항상 `{code, message}` 형식으로 |
| `alembic/` | 마이그레이션 (0001: 8개 테이블 + btree_gist) |
| `tests/` | 실제 PostgreSQL로 시연 시나리오 검증 (6개 테스트) |

## 배포 순서

### 0. 맥에서 파일 보내기

```bash
tailscale switch 7b00
scp ~/Downloads/mycarlog-api.zip uc@100.87.88.110:~/
```

### 1. 03uc: DB 만들기 (`ssh uc@100.116.150.70`)

```bash
sudo systemctl start postgresql            # 부팅 후 꺼져 있을 수 있음
sudo -u postgres psql -c "ALTER ROLE uc01 WITH LOGIN PASSWORD '새_비밀번호';"
sudo -u postgres psql -c "CREATE DATABASE mycarlog OWNER uc01;"
sudo -u postgres psql -d mycarlog -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"
```

새 DB를 따로 만들어 기존 `fastapidb`는 건드리지 않습니다. 소유자를 uc01로 두면 "앱 계정과 DB 소유자가 다른" 문제도 사라집니다.

### 2. 02uc: 설치와 마이그레이션 (`ssh uc@100.87.88.110`)

```bash
python3 -m zipfile -e mycarlog-api.zip ~/mycarlog-api
cd ~/mycarlog-api
python3 -m venv venv && . venv/bin/activate
pip install -r requirements.txt
cp .env.example .env && nano .env          # DB 비밀번호와 JWT_SECRET 입력
python3 -c "import secrets; print(secrets.token_urlsafe(48))"   # JWT_SECRET 값 만들기
alembic upgrade head                        # 8개 테이블 생성
```

### 3. 02uc: 서비스로 등록 (재부팅해도 자동 실행)

```bash
pkill -f "uvicorn main:app" || true        # 예전에 손으로 띄운 서버가 있으면 종료
sudo cp deploy/mycarlog-api.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now mycarlog-api
systemctl status mycarlog-api --no-pager
```

### 4. 확인과 시연 데이터

```bash
curl http://192.168.56.101/api/health      # {"status":"ok","db":"ok"} 이면 01uc→02uc→03uc 연결 완료
python scripts/seed_demo.py http://127.0.0.1:8000
```

- Swagger 문서: `http://100.89.210.72/api/docs` (Tailscale 연결된 기기)
- 시연 계정: `admin@demo.kr`, `driver1@demo.kr`, `driver2@demo.kr` / 비밀번호 `demo1234`

### 문제가 생기면

| 증상 | 확인할 것 |
| --- | --- |
| `/api/health` 502 | `systemctl status mycarlog-api`, `journalctl -u mycarlog-api -n 50` |
| DB 연결 실패 | 03uc `systemctl status postgresql`, `.env` 비밀번호, pg_hba의 192.168.56.102 허용 |
| `CREATE EXTENSION` 권한 오류 | 1단계를 `sudo -u postgres`로 실행했는지 |
| 8000번 포트 사용 중 | 예전 uvicorn 종료: `pkill -f "uvicorn main:app"` |

## 테스트

```bash
TEST_DATABASE_URL=postgresql+psycopg://uc01:비밀번호@192.168.56.103:5432/mycarlog_test pytest -q
```

테스트 DB의 public 스키마를 지우고 다시 만드니 반드시 테스트 전용 DB를 쓰세요.

## 주요 API

| 메서드 | 경로 | 설명 |
| --- | --- | --- |
| POST | `/auth/admin-signup` | 회사 만들기 + 관리자 가입 |
| POST | `/auth/signup` | 초대 코드로 운전자 가입 |
| POST | `/auth/login` | 토큰 발급 |
| GET | `/org` · `/org/members` | 회사 정보(관리자에게 초대 코드) · 구성원 |
| GET/POST | `/vehicles` | 차량 목록 · 등록(관리자) |
| POST | `/reservations` | 배차 예약, 겹치면 409 |
| GET | `/vehicles/{id}/reservations` | 차량 예약 현황 |
| POST | `/reservations/{id}/cancel` | 취소(본인·관리자) |
| POST | `/trips` | 운행일지 (운전자는 본인 예약 필수) |
| GET | `/reports/business-ratio?year=` | 차량별 업무사용비율 |
| GET | `/reports/trip-log.csv?vehicle_id=&year=` | 운행기록부 CSV |
| GET/POST | `/vehicles/{id}/goals` | 관리 주기 + 다음 관리 |
| PUT | `/goals/{id}/plan` | 정비 예정일 |
| GET/POST | `/vehicles/{id}/records` | 정비 기록 (기록자 포함) |

업무사용비율은 (일반 업무 + 출퇴근) 거리 ÷ 총 주행거리로 계산합니다. 세무 신고에 쓸 때는 회사 담당 세무사의 확인을 받으세요.
