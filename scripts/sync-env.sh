#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
ENV_FILE="${REPO_ROOT}/.env"

usage() {
  cat <<'EOF'
Usage:
  ./scripts/sync-env.sh lan
      Detects your Mac LAN IP (en0/en1), configures .env with http://<IP>:8000,
      and verifies http://<IP>:8000/api/v1/health.

  ./scripts/sync-env.sh tunnel <https-url>
      Validates <https-url>/api/v1/health and updates .env with <https-url>.
EOF
}

upsert_env_var() {
  local key="$1"
  local value="$2"
  local tmp_file

  touch "$ENV_FILE"
  tmp_file="$(mktemp)"
  awk -v k="$key" -v v="$value" '
    BEGIN { updated = 0 }
    $0 ~ ("^" k "=") {
      print k "=" v
      updated = 1
      next
    }
    { print }
    END {
      if (!updated) {
        print k "=" v
      }
    }
  ' "$ENV_FILE" > "$tmp_file"
  mv "$tmp_file" "$ENV_FILE"
}

check_health() {
  local base_url="$1"
  local health_url="${base_url%/}/api/v1/health"
  local body_file
  local http_code

  body_file="$(mktemp)"
  http_code="$(curl -sS -m 8 -o "$body_file" -w "%{http_code}" -H "Bypass-Tunnel-Reminder: true" "$health_url" || echo "000")"

  if [[ "$http_code" == "200" ]]; then
    echo "Health OK (200) at ${health_url}:"
    cat "$body_file"
    echo ""
    rm -f "$body_file"
    return 0
  fi

  echo "Health check failed at ${health_url} (HTTP ${http_code})." >&2
  if [[ -s "$body_file" ]]; then
    echo "Response:" >&2
    cat "$body_file" >&2
    echo "" >&2
  fi
  rm -f "$body_file"
  return 1
}

MODE="${1:-}"

case "$MODE" in
  lan)
    LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
    if [[ -z "$LAN_IP" ]]; then
      echo "Error: Could not detect LAN IP on en0 or en1. Check Wi-Fi connection." >&2
      exit 1
    fi
    TARGET_URL="http://${LAN_IP}:8000"
    upsert_env_var "EXPO_PUBLIC_DEMO_MODE" "false"
    upsert_env_var "EXPO_PUBLIC_API_BASE_URL" "$TARGET_URL"
    echo "Updated .env -> EXPO_PUBLIC_DEMO_MODE=false, EXPO_PUBLIC_API_BASE_URL=${TARGET_URL}"
    if ! check_health "$TARGET_URL"; then
      echo "Note: .env was updated, but FastAPI is not reachable at ${TARGET_URL}." >&2
      echo "Ensure uvicorn is bound to 0.0.0.0:8000 (e.g. uvicorn app.main:app --host 0.0.0.0 --port 8000)." >&2
      exit 1
    fi
    ;;

  tunnel)
    TUNNEL_URL="${2:-}"
    TUNNEL_URL="${TUNNEL_URL%/}"
    if [[ -z "$TUNNEL_URL" ]]; then
      echo "Error: Missing tunnel URL." >&2
      usage
      exit 1
    fi
    if [[ ! "$TUNNEL_URL" =~ ^https?:// ]]; then
      echo "Error: Tunnel URL must start with http:// or https:// (got: ${TUNNEL_URL})." >&2
      exit 1
    fi
    if ! check_health "$TUNNEL_URL"; then
      echo "Refusing to write unreachable tunnel URL into .env." >&2
      exit 1
    fi
    upsert_env_var "EXPO_PUBLIC_DEMO_MODE" "false"
    upsert_env_var "EXPO_PUBLIC_API_BASE_URL" "$TUNNEL_URL"
    echo "Updated .env -> EXPO_PUBLIC_DEMO_MODE=false, EXPO_PUBLIC_API_BASE_URL=${TUNNEL_URL}"
    ;;

  *)
    usage
    exit 1
    ;;
esac
