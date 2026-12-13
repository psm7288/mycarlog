#!/usr/bin/env bash
# 백엔드(api/)를 was 서버에 올리고 재시작한다.
# 기본은 Azure 클라우드. 맥 VM에 올리려면: WAS=uc@192.168.56.102 ./deploy/api.sh
# 처음 한 번은 venv·.env·systemd 등록을 먼저 해야 한다(deploy/README.md).
set -euo pipefail
WAS=${WAS:-uc@20.239.65.250}
cd "$(dirname "$0")/.."
rsync -av --delete --exclude venv/ --exclude .env --exclude __pycache__/ --exclude .pytest_cache/ api/ "$WAS":~/mycarlog-api/
ssh -t "$WAS" 'cd ~/mycarlog-api && venv/bin/pip install -q -r requirements.txt && venv/bin/alembic upgrade head && sudo systemctl restart mycarlog-api && sleep 2 && curl -s http://127.0.0.1:8000/health; echo'
