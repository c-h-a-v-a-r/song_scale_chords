#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

PID_FILE="$SCRIPT_DIR/.server.pid"
LOG_FILE="$SCRIPT_DIR/.server.log"
PORT="${PORT:-5173}"
VITE_BIN="$SCRIPT_DIR/node_modules/.bin/vite"

load_node() {
  if ! command -v node >/dev/null 2>&1; then
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    if [ -s "$NVM_DIR/nvm.sh" ]; then
      # shellcheck source=/dev/null
      . "$NVM_DIR/nvm.sh"
    fi
  fi
  if ! command -v node >/dev/null 2>&1; then
    echo "Error: node not found in PATH or \$NVM_DIR." >&2
    exit 1
  fi
}

is_running() {
  if [ -f "$PID_FILE" ]; then
    local pid
    pid="$(cat "$PID_FILE" 2>/dev/null || true)"
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      return 0
    fi
    rm -f "$PID_FILE"
  fi
  return 1
}

start_server() {
  local mode="preview"
  local use_https="true"
  local rebuild="false"

  for arg in "$@"; do
    case "$arg" in
      --dev) mode="dev" ;;
      --preview) mode="preview" ;;
      --http) use_https="false" ;;
      --https) use_https="true" ;;
      --build|--rebuild) rebuild="true" ;;
      *)
        echo "Unknown option: $arg" >&2
        usage
        exit 1
        ;;
    esac
  done

  if is_running; then
    echo "Server is already running (PID $(cat "$PID_FILE"))."
    status_server
    return 0
  fi

  load_node

  if [ ! -x "$VITE_BIN" ]; then
    echo "Error: Vite binary not found at $VITE_BIN. Run npm install first." >&2
    exit 1
  fi

  if [ "$mode" = "preview" ] && { [ ! -d "$SCRIPT_DIR/dist" ] || [ "$rebuild" = "true" ]; }; then
    echo "Building production PWA bundle..."
    npm run build
  fi

  local vite_args
  if [ "$mode" = "dev" ]; then
    vite_args=(--host --port "$PORT" --strictPort)
  else
    vite_args=(preview --host --port "$PORT" --strictPort)
  fi

  : > "$LOG_FILE"
  if [ "$use_https" = "true" ]; then
    VITE_HTTPS=true nohup "$VITE_BIN" "${vite_args[@]}" >"$LOG_FILE" 2>&1 &
  else
    VITE_HTTPS=false nohup "$VITE_BIN" "${vite_args[@]}" >"$LOG_FILE" 2>&1 &
  fi
  local pid=$!
  echo "$pid" > "$PID_FILE"

  local waited=0
  while [ "$waited" -lt 25 ]; do
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "Server failed to start. Log:" >&2
      cat "$LOG_FILE" >&2
      rm -f "$PID_FILE"
      exit 1
    fi
    if grep -q "ready in\|Local:" "$LOG_FILE" 2>/dev/null; then
      break
    fi
    sleep 0.2
    waited=$((waited + 1))
  done

  echo "Server started (PID $pid, mode=$mode, https=$use_https)."
  cat "$LOG_FILE"
}

run_foreground() {
  local mode="preview"
  local use_https="true"
  local rebuild="false"

  for arg in "$@"; do
    case "$arg" in
      --dev) mode="dev" ;;
      --preview) mode="preview" ;;
      --http) use_https="false" ;;
      --https) use_https="true" ;;
      --build|--rebuild) rebuild="true" ;;
      *)
        echo "Unknown option: $arg" >&2
        usage
        exit 1
        ;;
    esac
  done

  if is_running; then
    echo "Server is already running (PID $(cat "$PID_FILE"))." >&2
    exit 1
  fi

  load_node

  if [ ! -x "$VITE_BIN" ]; then
    echo "Error: Vite binary not found at $VITE_BIN. Run npm install first." >&2
    exit 1
  fi

  if [ "$mode" = "preview" ] && { [ ! -d "$SCRIPT_DIR/dist" ] || [ "$rebuild" = "true" ]; }; then
    echo "Building production PWA bundle..."
    npm run build
  fi

  local vite_args
  if [ "$mode" = "dev" ]; then
    vite_args=(--host --port "$PORT" --strictPort)
  else
    vite_args=(preview --host --port "$PORT" --strictPort)
  fi

  echo "$$" > "$PID_FILE"
  trap 'rm -f "$PID_FILE"' EXIT
  if [ "$use_https" = "true" ]; then
    export VITE_HTTPS=true
  else
    export VITE_HTTPS=false
  fi
  exec "$VITE_BIN" "${vite_args[@]}"
}

stop_server() {
  if ! is_running; then
    echo "Server is not running."
    return 0
  fi

  local pid
  pid="$(cat "$PID_FILE")"
  echo "Stopping server (PID $pid)..."

  pkill -TERM -P "$pid" 2>/dev/null || true
  kill -TERM "$pid" 2>/dev/null || true

  local waited=0
  while kill -0 "$pid" 2>/dev/null && [ "$waited" -lt 25 ]; do
    sleep 0.2
    waited=$((waited + 1))
  done

  if kill -0 "$pid" 2>/dev/null; then
    pkill -KILL -P "$pid" 2>/dev/null || true
    kill -KILL "$pid" 2>/dev/null || true
  fi

  rm -f "$PID_FILE"
  echo "Server stopped."
}

status_server() {
  if is_running; then
    echo "Server is RUNNING (PID $(cat "$PID_FILE"))."
    if [ -f "$LOG_FILE" ]; then
      grep -E "Local:|Network:" "$LOG_FILE" || true
    fi
  else
    echo "Server is STOPPED."
  fi
}

show_logs() {
  if [ -f "$LOG_FILE" ]; then
    cat "$LOG_FILE"
  else
    echo "No log file at $LOG_FILE."
  fi
}

usage() {
  cat <<EOF
Usage: ./server.sh <command> [options]

Commands:
  start [--preview|--dev] [--https|--http] [--rebuild]
      Start the server in the background (default: --preview --https on port $PORT).
      --preview   Serve built PWA from dist/ (required for offline Service Worker)
      --dev       Run Vite HMR dev server
      --https     Serve over HTTPS (required for phone mic over Wi-Fi)
      --http      Serve over plain HTTP (for localhost or USB adb reverse)
      --rebuild   Force rebuild before starting preview
  stop        Stop the background server
  restart     Stop then start with any provided options
  status      Show running PID and URLs
  logs        Print server log output
EOF
}

cmd="${1:-}"
shift || true

case "$cmd" in
  start) start_server "$@" ;;
  run) run_foreground "$@" ;;
  stop) stop_server ;;
  restart)
    stop_server
    start_server "$@"
    ;;
  status) status_server ;;
  logs) show_logs ;;
  *)
    usage
    exit 1
    ;;
esac
