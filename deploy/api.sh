#!/usr/bin/env bash
# 백엔드(api/)를 02uc에 올리고 재시작한다. 실행 전: tailscale switch 7b00
# 처음 한 번은 api/README.md의 "배포 순서" 1~3단계(DB 생성, venv, .env, systemd)를 먼저 해야 한다.
set -euo pipefail
WAS=uc@100.87.88.110
cd "$(dirname "$0")/.."
rsync -av --delete --exclude venv/ --exclude .env --exclude __pycache__/ --exclude .pytest_cache/ api/ "$WAS":~/mycarlog-api/
ssh -t "$WAS" 'cd ~/mycarlog-api && venv/bin/pip install -q -r requirements.txt && venv/bin/alembic upgrade head && sudo systemctl restart mycarlog-api && sleep 2 && curl -s http://127.0.0.1:8000/health; echo'
