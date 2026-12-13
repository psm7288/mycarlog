<div align="center">

# 🚗 마이카로그 · 법인 차량 관리

**회사 차량을 여러 직원이 함께 쓸 때 필요한 배차 예약 · 운행일지 · 정비 관리를 하나로**

### 👉 [https://mycarlog.duckdns.org](https://mycarlog.duckdns.org)

울산과학대학교 백엔드 프로젝트 · 박수민 · 이선협 · 최명찬

</div>

---

## 📌 프로젝트 개요

처음에는 **개인 차계부**였습니다. 그런데 혼자 쓰는 앱은 휴대폰 안에만 저장해도 충분해서, **서버가 꼭 있어야 할 이유**가 약했습니다.

그래서 주제를 **법인 차량**으로 바꿨습니다. 회사 차량은 여러 직원이 함께 쓰기 때문에 서버가 반드시 필요합니다.

| 회사에서 생기는 문제 | 서버가 해결하는 방법 |
| --- | --- |
| 두 사람이 같은 차를 같은 시간에 예약 | DB가 **시간 겹침을 거절** |
| 누가 언제 몇 km를 탔는지 모름 | 직원 모두의 **운행일지를 한곳에 저장** |
| 세금 신고용 업무사용비율 계산이 번거로움 | 서버가 **자동 집계** + 운행기록부 CSV |
| 다른 회사나 다른 직원 데이터가 섞이면 안 됨 | **회사별 격리**와 **관리자/운전자 권한** |

## 🛠️ 기술 스택

| 구분 | 사용 기술 |
| --- | --- |
| 화면 | HTML · CSS · JavaScript (구조 · 디자인 · 동작 파일 분리, 빌드 없음), 다크 모드 대응 |
| 웹 서버 | Apache 2.4 (리버스 프록시), Let's Encrypt (certbot) |
| 백엔드 | Python 3.12, FastAPI, SQLAlchemy 2.1, Pydantic, Alembic, PyJWT, bcrypt |
| DB | PostgreSQL 16 (`btree_gist` 확장으로 시간 겹침 제약) |
| 테스트 | pytest 7개 (권한, 회사 격리, 예약 충돌 409, 트랜잭션, 업무사용비율, 정비 주기, 탈퇴) |
| 인프라 | Azure for Students (Ubuntu 24.04 가상 머신 3대: web · was · db), DuckDNS, systemd |
| 개발 환경 | VS Code, VirtualBox (맥 로컬 3계층 VM), GitHub, ERDCloud |

## 📁 폴더 구조

```
mycarlog/
├── web/                  화면 (WEB 서버에 올라감)
│   ├── index.html        화면 뼈대 (CSS · JS를 불러오기만 함)
│   ├── css/
│   │   └── app.css       디자인: 색상(네이비 + 민트), 다크 모드, 카드 · 달력
│   ├── js/
│   │   ├── common.js     공통 도구: 날짜 · 숫자 · 아이콘, 오류 형식
│   │   ├── mock.js       시연 모드용 가짜 서버 (127.0.0.1에서만 사용)
│   │   └── app.js        앱 본체: API 호출, 화면 그리기, 버튼 동작
│   ├── favicon.ico       브라우저 탭 로고
│   └── apple-touch-icon.png  휴대폰 홈 화면 로고
├── api/                  백엔드 (WAS 서버에 올라감)
│   ├── main.py           FastAPI 앱 시작점, /health
│   ├── app/              서버 코드 (아래 표)
│   ├── alembic/          DB 마이그레이션 (versions/0001_fleet_initial.py: 테이블 8개)
│   ├── tests/            pytest 테스트
│   ├── scripts/          시연 데이터 넣기 (seed_demo.py)
│   ├── deploy/           systemd 서비스 파일 (mycarlog-api.service)
│   ├── requirements.txt  파이썬 패키지 목록
│   └── .env.example      환경변수 예시 (실제 .env는 Git에 올리지 않음)
├── deploy/               맥에서 서버로 올리는 배포 스크립트
│   ├── web.sh            화면을 web 서버에 업로드 (이전 화면 자동 백업)
│   └── api.sh            백엔드를 was 서버에 업로드 → 마이그레이션 → 재시작
├── docs/
│   └── erd.png           ERD 이미지 (ERDCloud)
├── archive/              법인 차량 전환 전 개인 차계부 화면 (참고용)
└── .vscode/              VS Code 추천 확장, Live Server 설정
```

### 백엔드 `api/app/` 구성

요청 하나는 **routers → services → repositories → DB** 순서로 지나갑니다.

| 폴더 · 파일 | 하는 일 |
| --- | --- |
| `routers/` | URL과 기능 연결 (API 30개). `accounts` 계정 · `fleet` 차량 · 예약 · 운행일지 · `maintenance` 정비 · `reports` 리포트 |
| `schemas/` | 요청 · 응답 형식 검사 (Pydantic) |
| `auth/` | bcrypt 비밀번호 해시, JWT 발급 · 확인, 관리자 전용 검사 |
| `services/` | 업무 규칙: 예약 충돌, 운행일지 트랜잭션, 다음 정비일 계산, 업무사용비율 |
| `repositories/` | DB 조회 SQL (회사별 조회, 업무사용비율 집계) |
| `models/` | 테이블 8개 정의 (SQLAlchemy) |
| `exceptions/` | 오류를 `{"code", "message"}` 형식으로 통일 |
| `config.py` · `database.py` | `.env` 설정 읽기, DB 연결 |

폴더마다 자세한 설명은 각 폴더의 `README.md`에 있습니다.

## 🗂️ ERD

8개 테이블입니다. 실제 테이블은 Alembic 마이그레이션(`api/alembic/versions/0001_fleet_initial.py`)으로 만들고, 이 그림은 설명용입니다.

![ERD](docs/erd.png)

## 🔒 보안

| 구분 | 적용한 내용 |
| --- | --- |
| 통신 | **HTTPS**(Let's Encrypt, 자동 갱신), http로 들어오면 https로 이동 |
| 네트워크 | 인터넷에는 `web`의 443만 공개. `was`(8000)와 `db`(5432)는 외부에서 닿지 않음 |
| DB 접속 | `db`는 **`was`에서 오는 접속만** 허용, 비밀번호는 scram-sha-256으로 확인 |
| 서버 접속 | SSH는 **키 인증만** 허용 (비밀번호 로그인 불가) |
| 비밀값 | DB 비밀번호와 JWT 키는 `was`의 `.env`에만 보관 (권한 600, Git 제외) |
| 비밀번호 저장 | **bcrypt 해시**로만 저장 → DB가 유출돼도 원래 비밀번호는 알 수 없음 |
| 로그인 · 권한 | JWT 토큰, 관리자/운전자 권한 분리, 회사별 데이터 격리 |
| 입력 검사 | 이메일 형식, 비밀번호 8자 이상 등을 서버가 다시 검사 (Pydantic) |
| 토큰 보관 | 브라우저 저장소에 남기지 않고 메모리에만 보관 |
| 웹 서버 | Apache 파일 목록 노출 차단(`Options -Indexes`) |
