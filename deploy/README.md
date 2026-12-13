# deploy/ · 서버 배포 스크립트

맥에서 실행해 화면과 서버 코드를 서버에 올립니다. SSH 키(`~/.ssh/id_ed25519`)로 접속하므로 비밀번호를 묻지 않습니다.

## 운영 서버 (Azure for Students, eastasia)

공개 주소: **https://mycarlog.duckdns.org** (예비: https://mycarlog-psm.eastasia.cloudapp.azure.com)

| 서버 | 맥 VM에서 | 공인 IP (SSH) | 내부 IP | 하는 일 |
| --- | --- | --- | --- | --- |
| `web` | 01uc | 20.205.122.166 | 10.0.1.4 | Apache 443(80은 https로 넘김), `/` → `~/www`, `/api/` → was:8000, Let's Encrypt 인증서(두 주소, 자동 갱신) |
| `was` | 02uc | 20.239.65.250 | 10.0.1.5 | FastAPI(uvicorn, systemd `mycarlog-api`) |
| `db` | 03uc | 20.205.57.87 | 10.0.1.6 | PostgreSQL 16, `was`(10.0.1.5)에서만 접속 허용 |

## 스크립트

| 파일 | 대상 | 하는 일 |
| --- | --- | --- |
| `web.sh` | `web` | `~/www`를 `~/www-backup/www-날짜시각`으로 백업 → `web/index.html` 올리기 → 권한 644 |
| `api.sh` | `was` | `api/`를 `~/mycarlog-api/`로 동기화(`venv/`, `.env` 제외) → 패키지 설치 → `alembic upgrade head` → 재시작 → `/health` 확인 |

```bash
./deploy/api.sh     # 서버 코드를 바꿨을 때
./deploy/web.sh     # 화면을 바꿨을 때
```

맥 VM(로컬 3계층)에 올릴 때는 주소만 바꿔서 실행합니다.

```bash
WAS=uc@192.168.56.102 ./deploy/api.sh
WEB=uc@192.168.56.101 SITE=http://192.168.56.101 ./deploy/web.sh
```

- 화면을 되돌리려면 web 서버에서 `cp -a ~/www-backup/www-날짜시각/. ~/www/`.
- `.env`(DB 비밀번호, JWT 키)는 was 서버에만 있습니다. 저장소에 올리지 않습니다.

## 확인

- `curl https://mycarlog.duckdns.org/api/health` → `{"status":"ok","db":"ok"}`
- 실패하면 was 서버에서 `journalctl -u mycarlog-api -n 50`

## 크레딧 아끼기 (Azure Cloud Shell)

```bash
az vm deallocate -g mycarlog-rg -n was      # 서버 요금 멈춤 (web, db도 같은 방식)
az vm start -g mycarlog-rg -n was           # 다시 켜기
```

켜는 순서는 db → was → web 입니다. 공인 IP는 고정(Static)이라 껐다 켜도 바뀌지 않습니다.

## 주소(DNS)

- `mycarlog.duckdns.org`: DuckDNS(GitHub psm7288 계정으로 로그인)에서 current ip를 20.205.122.166으로 지정. 공인 IP가 고정이라 다시 바꿀 일은 없습니다. DuckDNS token은 비밀번호처럼 다룹니다.
- `mycarlog-psm.eastasia.cloudapp.azure.com`: Azure 공인 IP(webPublicIP)의 DNS 이름.
- 인증서 하나에 두 주소가 들어 있습니다(`/etc/letsencrypt/live/mycarlog-psm.eastasia.cloudapp.azure.com/`). Apache: `mycarlog.conf`(80, https로 넘김), `mycarlog-le-ssl.conf`(443, 화면과 /api 프록시).
