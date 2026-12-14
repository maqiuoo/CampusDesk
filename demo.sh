#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
export CAMPUSDESK_PORT="${CAMPUSDESK_PORT:-3000}"
export CAMPUSDESK_ORIGIN="http://localhost:$CAMPUSDESK_PORT"
if [[ -n "${CODESPACE_NAME:-}" ]]; then
  domain="${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
  CAMPUSDESK_ORIGIN="https://$CODESPACE_NAME-$CAMPUSDESK_PORT.$domain"
fi

compose() { docker compose -f compose.demo.yaml "$@"; }
if [[ ${1:-} == stop ]]; then
  compose down
  exit
fi
if ! compose up -d --build --wait; then
  compose logs --tail=20 init web reports
  exit 1
fi
echo "CampusDesk: $CAMPUSDESK_ORIGIN"
if [[ -n "${CODESPACE_NAME:-}" ]]; then
  echo "Scan with your iPhone and sign in with the same GitHub account."
  compose exec -T jobs node -e 'require("qrcode").toString(
    process.env.BETTER_AUTH_URL, { type: "terminal", small: true }
  ).then(console.log)'
fi
echo "Stop with: bash demo.sh stop"
