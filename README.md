# 마이카로그 · 법인 차량 관리

회사 차량을 여러 직원이 함께 쓰는 앱입니다. 배차 예약, 운행일지(업무사용비율), 정비 관리.

```
브라우저 → 01uc Apache :80 ─┬─ /       → ~/www/index.html   (web/)
                           └─ /api/*  → 02uc FastAPI :8000 (api/) → 03uc PostgreSQL (DB mycarlog)
```

## ERD

8개 테이블과 관계. 실제 테이블의 기준은 `api/alembic/versions/0001_fleet_initial.py`이고, 이 그림은 설명용입니다.

![ERD](docs/erd.png)

## 폴더

| 폴더 | 내용 | 담당 |
| --- | --- | --- |
| `web/index.html` | 앱 화면 (한 파일, 빌드 없음). 시연 모드 내장 → `web/README.md` | 최명찬 · 이선협 |
| `api/` | FastAPI 백엔드, Alembic, 테스트. 배포는 `api/README.md`, 코드 구조는 `api/app/README.md` | 박수민 · 이선협 |
| `deploy/` | `web.sh`(01uc에 화면 올리기), `api.sh`(02uc에 백엔드 올리고 재시작) → `deploy/README.md` | 박수민 |
| `docs/` | 설계 문서. `erd.png` (ERDCloud에서 내보낸 ERD) | 박수민 |
| `archive/` | 법인 차량 전환 전 개인 차계부 화면 (참고용) → `archive/README.md` | |

## 1. 화면만 작업할 때 (서버 불필요)

VS Code에서 이 폴더를 열고 추천 확장(Live Server)을 설치한 뒤, 오른쪽 아래 **Go Live**를 누릅니다.
`http://127.0.0.1:5500/` 에서 **시연 모드**로 열립니다.

- 시연 모드는 서버와 같은 규칙(예약 겹침 409, 권한, 업무사용비율)으로 브라우저 안에서만 동작합니다.
- **새로고침하면 데이터가 처음 상태로 돌아갑니다.** 저장이 사라진 게 아닙니다.
- 시연 계정: `admin@demo.kr`, `driver1@demo.kr`, `driver2@demo.kr` / `demo1234`

## 2. 내 PC에서 실제 API에 붙일 때

로컬 PostgreSQL이 필요합니다 (맥: `brew install postgresql@16 && brew services start postgresql@16`).

```bash
createdb mycarlog
psql -d mycarlog -c "CREATE EXTENSION IF NOT EXISTS btree_gist;"

cd api
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
echo "DATABASE_URL=postgresql+psycopg://$(whoami)@localhost:5432/mycarlog" > .env
echo "JWT_SECRET=local-dev-secret" >> .env
alembic upgrade head
uvicorn main:app --reload --port 8000          # 터미널 하나는 이걸로 계속 켜 둠
python scripts/seed_demo.py http://127.0.0.1:8000   # 다른 터미널에서, 시연 계정·차량 넣기
```

그다음 브라우저에서 `http://127.0.0.1:5500/?api=http://127.0.0.1:8000` 를 엽니다.
로그인 화면 배지가 **서버 연결**로 바뀌면 실제 API를 쓰는 중입니다. API 문서는 `http://127.0.0.1:8000/docs`.

확인할 것: 시연 모드와 실제 API의 응답 필드·에러 코드가 같아야 화면이 깨지지 않습니다.
예약 → 겹치는 예약(409) → 운행일지 저장 → 정비 기록 → 리포트·CSV를 한 번씩 돌려 보세요.

## 3. 서버에 배포

```bash
tailscale switch 7b00        # VM이 있는 개인 tailnet (팀원 tailnet c9c2에서는 VM이 안 보임)
./deploy/api.sh              # 처음 한 번은 api/README.md "배포 순서" 1~3단계를 먼저
./deploy/web.sh
```

`http://100.89.210.72/` 접속 → 배지가 **서버 연결**이면 성공. 01uc 주소로 열면 화면이 자동으로 `/api`를 부릅니다.

## 주의

- `.env`(DB 비밀번호, JWT_SECRET)는 Git에 올리지 않습니다. `api/.env.example`만 올립니다.
- 02uc의 예전 `/home/uc/fastapi` uvicorn이 8000번을 쓰고 있으면 먼저 종료해야 합니다.
