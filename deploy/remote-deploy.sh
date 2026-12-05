#!/usr/bin/env bash
# personal-server 에서 실행되는 배포 스크립트 (GitHub Actions 가 ssh 로 부른다).
#
#   IMAGE_TAG=<커밋 sha> DOMAIN=<도메인> ./remote-deploy.sh
#
# 같은 폴더에 Actions 가 올려 둔 images.tar.gz(web/api 이미지), docker-compose.yml, Caddyfile, scripts/ 가 있어야 한다.
set -euo pipefail
cd "$(dirname "$0")"

: "${IMAGE_TAG:?IMAGE_TAG 가 필요합니다}"
: "${DOMAIN:?DOMAIN 이 필요합니다}"

echo "[deploy] 이미지 불러오기"
gunzip -c images.tar.gz | docker load
rm -f images.tar.gz

# .env 의 다른 값(LLM_* 등 서버에서 직접 넣은 값)은 그대로 두고 IMAGE_TAG, DOMAIN 만 바꾼다
touch .env
grep -vE '^(IMAGE_TAG|DOMAIN)=' .env > .env.tmp || true
printf 'IMAGE_TAG=%s\nDOMAIN=%s\n' "$IMAGE_TAG" "$DOMAIN" >> .env.tmp
mv .env.tmp .env
chmod 600 .env

echo "[deploy] 컨테이너 올리기 (IMAGE_TAG=$IMAGE_TAG)"
docker compose up -d --remove-orphans --wait --wait-timeout 120

echo "[deploy] 지난 이미지 정리"
for repo in live-talk-web live-talk-api; do
  docker images "$repo" --format '{{.Repository}}:{{.Tag}}' | grep -v ":${IMAGE_TAG}\$" | xargs -r docker rmi || true
done
docker image prune -f >/dev/null

docker compose ps
echo "[deploy] 완료: https://${DOMAIN}"
