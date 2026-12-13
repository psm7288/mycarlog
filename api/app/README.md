# api/app/ · 서버 코드

요청 하나는 **routers → services → repositories → DB** 순서로 지나갑니다. 02uc의 기존 FastAPI 코드와 같은 구조입니다.

```
요청 → routers(URL 연결) → schemas(형식 검사) → auth(로그인·권한)
     → services(업무 규칙) → repositories(SQL) → models(테이블) → PostgreSQL
오류 → exceptions → {"code": "...", "message": "..."}
```

## 폴더와 파일

| 위치 | 비유 | 내용 |
| --- | --- | --- |
| `config.py` | 설정 | `.env`(또는 환경변수)에서 `DATABASE_URL`, `JWT_SECRET`, `JWT_MINUTES`, `APP_TIMEZONE`을 읽음 |
| `database.py` | DB 연결 | SQLAlchemy engine, 요청마다 세션을 여닫는 `get_db` |
| `routers/` | 주문 접수 | URL과 서비스 함수 연결. `accounts`, `fleet`, `maintenance`, `reports` 4개 파일 |
| `schemas/` | 주문서 검사 | 요청·응답 형식(Pydantic). 날짜 형식, 정수, 시간대 포함 시각 |
| `auth/` | 출입 관리 | bcrypt 비밀번호 해시, JWT 발급·검사(`current_user`), 관리자 전용(`admin_only`) |
| `services/` | 업무 규칙 | 권한, 예약 충돌, 운행일지 트랜잭션, 다음 정비일 계산, 리포트 |
| `repositories/` | 창고 조회 | 회사별 조회, 항목별 마지막 정비(`DISTINCT ON`), 업무사용비율 집계 SQL |
| `models/` | 창고 설계도 | 테이블 8개 |
| `exceptions/` | 오류 창구 | `AppError`를 `{code, message}` JSON으로 바꿈. 화면의 빨간 오류 상자가 이 형식을 보여 줌 |

## services/

| 파일 | 주요 함수 |
| --- | --- |
| `accounts.py` | 관리자 가입(회사 생성), 초대 코드로 운전자 가입, 로그인, 초대 코드 재발급 |
| `fleet.py` | 차량 등록·수정, 주행거리 갱신, **예약 생성(겹치면 409)**, 예약 취소, **운행일지 저장(일지 + 차량 주행거리 + 주행거리 이력 + 예약 완료를 한 트랜잭션)** |
| `maintenance.py` | 관리 주기와 다음 정비일 계산, 예정일, 정비 기록 추가·삭제 |
| `reports.py` | 업무사용비율, 운행기록부 CSV |

## API 30개 (`routers/`)

| 파일 | 메서드 · 경로 | 설명 |
| --- | --- | --- |
| `accounts.py` | POST `/auth/admin-signup` | 회사 만들기 + 관리자 가입 |
| | POST `/auth/signup` | 초대 코드로 운전자 가입 |
| | POST `/auth/login` | 토큰 발급 |
| | GET `/auth/me` | 내 정보 |
| | DELETE `/auth/me` | 회원 탈퇴 (본인). 관리자가 혼자면 409 `LAST_ADMIN` |
| | GET `/org` | 회사 정보 (관리자에게만 초대 코드) |
| | POST `/org/invite-code` | 초대 코드 재발급 (관리자) |
| | GET `/org/members` | 구성원 목록 (관리자) |
| | DELETE `/org/members/{id}` | 직원 삭제 (관리자). 지우지 않고 `deleted_at`만 채움, 남은 예약은 취소 |
| `fleet.py` | GET · POST `/vehicles` | 차량 목록 · 등록(관리자) |
| | GET · PUT `/vehicles/{id}` | 차량 조회 · 수정(관리자) |
| | POST `/vehicles/{id}/odometer` | 주행거리 갱신 |
| | GET `/vehicles/{id}/reservations` | 차량 예약 현황 (`start`, `end`) |
| | POST `/reservations` | 배차 예약, 겹치면 409 `RESERVATION_CONFLICT` |
| | GET `/reservations/me` | 내 예약 |
| | POST `/reservations/{id}/cancel` | 예약 취소 (본인·관리자) |
| | POST `/trips` | 운행일지 (운전자는 본인 예약 필수) |
| | GET `/vehicles/{id}/trips` | 월별 운행 (`year`, `month`) |
| `maintenance.py` | GET · POST `/vehicles/{id}/goals` | 관리 주기 + 다음 관리 · 추가(관리자) |
| | PUT · DELETE `/goals/{id}` | 관리 주기 수정 · 삭제(관리자) |
| | PUT `/goals/{id}/plan` | 정비 예정일 |
| | GET · POST `/vehicles/{id}/records` | 정비 기록 조회 · 추가 |
| | DELETE `/records/{id}` | 정비 기록 삭제 (본인·관리자) |
| `reports.py` | GET `/reports/business-ratio?year=` | 차량별 업무사용비율 (관리자) |
| | GET `/reports/trip-log.csv?vehicle_id=&year=` | 운행기록부 CSV (관리자) |

`main.py`의 GET `/health`(서버·DB 확인)는 별도입니다. 초대 코드 재발급, 차량 수정, 관리 주기 수정·삭제, 정비 기록 삭제는 아직 화면에서 쓰지 않습니다.

## 테이블 8개 (`models/`)

| 테이블 | 내용 |
| --- | --- |
| `organizations` | 회사 (이름, 초대 코드) |
| `users` | 직원 (회사, 이메일, 비밀번호 해시, 역할 admin/driver) |
| `vehicles` | 차량 (회사, 번호판, 차종, 현재 주행거리, 운행 여부) |
| `reservations` | 배차 예약. 같은 차량 시간 겹침을 `EXCLUDE USING gist`로 DB가 거절 (취소된 예약 제외) |
| `trip_logs` | 운행일지 (출발·도착 km, 목적 business/commute/personal, 방문지) |
| `odometer_logs` | 주행거리 변경 이력 |
| `maintenance_goals` | 정비 관리 주기 (개월·km, 예정일, 기록이 없을 때의 기준 시점) |
| `maintenance_records` | 정비 기록 (날짜, km, 비용, 기록자) |

모든 조회는 로그인한 사용자의 `org_id`로 걸러서 다른 회사 데이터는 보이지 않습니다.
