#!/bin/bash
# Creates a Splunk auth token for the Splunk VS Code extension and writes it to .vscode/settings.json.
set -e

api="https://localhost:8089/services"
auth="admin:$SPLUNK_PASSWORD"
timeout=${SPLUNK_TOKEN_TIMEOUT:-300}
start=$SECONDS

# Waits for check to succeed (return 0), printing the reason it gives whenever that changes. Stops
# at once if check returns 2, and gives up after $timeout seconds.
wait_for() {
  local what=$1 check=$2 last="" reason rc
  while true; do
    rc=0
    reason=$($check) || rc=$?
    [ "$rc" -eq 0 ] && return 0
    if [ "$rc" -eq 2 ]; then
      echo "$reason" >&2
      exit 1
    fi
    if [ "$reason" != "$last" ]; then
      echo "Waiting for $what ($reason)..."
      last=$reason
    fi
    if ((SECONDS - start >= timeout)); then
      echo "Gave up after ${timeout}s waiting for $what: $reason" >&2
      exit 1
    fi
    sleep 5
  done
}

splunk_up() {
  local code
  code=$(curl -sk -o /dev/null -w "%{http_code}" -u "$auth" --max-time 5 "$api/server/info" || true)
  case $code in
  200) return 0 ;;
  401)
    echo "Splunk rejected admin:\$SPLUNK_PASSWORD"
    return 2
    ;;
  *)
    echo "not responding yet"
    return 1
    ;;
  esac
}

# Splunk stores auth tokens in the KV store, which can take a minute to start on a new container.
kvstore_ready() {
  local status
  status=$(curl -sk -u "$auth" --max-time 5 "$api/kvstore/status?output_mode=json" |
    jq -r '.entry[0].content.current.status // empty' 2>/dev/null)
  [ "$status" = "ready" ] || {
    echo "${status:-status unknown}"
    return 1
  }
}

request_token() {
  local response
  response=$(curl -sk -u "$auth" --max-time 10 "$api/authorization/tokens" \
    -d name=admin -d audience=vscode -d output_mode=json)
  token=$(echo "$response" | jq -r '.entry[0].content.token // empty' 2>/dev/null)
  [ -n "$token" ] || {
    local message
    message=$(echo "$response" | jq -r '[.messages[]?.text] | join("; ")' 2>/dev/null)
    echo "${message:-unexpected response}"
    return 1
  }
}

wait_for "Splunk" splunk_up
echo "Splunk is up."
wait_for "the KV store" kvstore_ready
echo "KV store is ready."

token=""
until request_token >/tmp/token-error; do
  echo "Token request failed: $(cat /tmp/token-error). Retrying in 5s..."
  if ((SECONDS - start >= timeout)); then
    echo "Gave up after ${timeout}s requesting a token." >&2
    exit 1
  fi
  sleep 5
done
rm -f /tmp/token-error
echo "Token acquired after $((SECONDS - start))s."

mkdir -p .vscode
cat >.vscode/settings.json <<EOF
{
  "splunk.commands.token": "$token"
}
EOF
