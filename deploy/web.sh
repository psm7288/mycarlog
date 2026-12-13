#!/usr/bin/env bash
# 화면(web/: index.html, css/, js/, 로고)을 web 서버 Apache에 올린다.
# 기본은 Azure 클라우드. 맥 VM에 올리려면: WEB=uc@192.168.56.101 ./deploy/web.sh
set -euo pipefail
WEB=${WEB:-uc@20.205.122.166}
SITE=${SITE:-https://mycarlog.duckdns.org}
cd "$(dirname "$0")/.."
stamp=$(date +%Y%m%d-%H%M%S)
ssh "$WEB" "mkdir -p ~/www-backup && cp -a ~/www ~/www-backup/www-$stamp"
scp -r web/index.html web/favicon.ico web/apple-touch-icon.png web/css web/js "$WEB":~/www/
ssh "$WEB" "find ~/www -type d -exec chmod 755 {} + && find ~/www -type f -exec chmod 644 {} +"
echo "완료: $SITE/  (이전 화면은 web 서버 ~/www-backup/www-$stamp)"
