#!/usr/bin/env bash
# 화면(web/index.html)을 01uc Apache에 올린다. 실행 전: tailscale switch 7b00
set -euo pipefail
WEB=uc@100.89.210.72
cd "$(dirname "$0")/.."
stamp=$(date +%Y%m%d-%H%M%S)
ssh "$WEB" "mkdir -p ~/www-backup && cp -a ~/www ~/www-backup/www-$stamp"
scp web/index.html "$WEB":~/www/index.html
echo "완료: http://100.89.210.72/  (이전 화면은 01uc ~/www-backup/www-$stamp)"
