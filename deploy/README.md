# deploy/ · 서버 배포 스크립트

맥에서 실행해 화면과 서버 코드를 VM에 올립니다. 실행 전에 VM이 있는 tailnet으로 바꿔야 합니다.

```bash
tailscale switch 7b00      # 팀원 tailnet(c9c2)에서는 VM이 보이지 않음
```

| 파일 | 대상 | 하는 일 |
| --- | --- | --- |
| `web.sh` | 01uc `100.89.210.72` | `~/www`를 `~/www-backup/www-날짜시각`으로 백업한 뒤 `web/index.html`을 `~/www/index.html`로 올림 |
| `api.sh` | 02uc `100.87.88.110` | `api/`를 `~/mycarlog-api/`로 동기화(`venv/`, `.env` 제외) → 패키지 설치 → `alembic upgrade head` → `sudo systemctl restart mycarlog-api` → `/health` 확인 |

## 사용

```bash
./deploy/api.sh     # 서버 코드를 바꿨을 때
./deploy/web.sh     # 화면을 바꿨을 때
```

- `api.sh`는 **업데이트용**입니다. 처음 한 번은 `api/README.md`의 "배포 순서" 1~3단계(03uc DB 생성, 02uc venv·`.env`, systemd 등록)를 먼저 해야 합니다.
- `api.sh`는 마지막에 sudo 비밀번호를 물을 수 있습니다.
- 화면을 되돌리려면 01uc에서 `cp -a ~/www-backup/www-날짜시각/. ~/www/`.

## 확인

- `http://100.89.210.72/` 로그인 화면 배지가 **서버 연결**
- `curl http://100.89.210.72/api/health` → `{"status":"ok","db":"ok"}`
- 실패하면 02uc에서 `journalctl -u mycarlog-api -n 50`
