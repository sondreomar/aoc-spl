#!/bin/bash
set -e

# The Splunk extension's token needs the KV store, which takes about a minute to start on a new
# container, so it's requested in the background while the steps that don't need Splunk run.
printf "\nGet splunk token (in the background)...\n"
token_log=$(mktemp)
bash .devcontainer/get_splunk_token.sh >"$token_log" 2>&1 &
token_pid=$!

printf "\nSetup GitHub CLI config...\n"
mkdir -p $SPLUNK_HOME/.config/gh
cp /tmp/gh-config-host/hosts.yml $SPLUNK_HOME/.config/gh/hosts.yml
chmod 600 $SPLUNK_HOME/.config/gh/hosts.yml

printf "\nSetup python environment...\n"
uv sync --locked --python $SPLUNK_HOME/bin/python3
uv pip install $(uv pip freeze | grep splunk-sdk) --target app/bin/lib

printf "\nBuild frontend...\n"
(cd frontend && yarn install --frozen-lockfile && yarn build)

printf "\nConfigure app...\n"
bash .devcontainer/configure_app.sh

printf "\nWait for splunk token...\n"
# Show what it has logged so far, then follow it live until it exits.
tail -n +1 -f --pid="$token_pid" "$token_log"
token_status=0
wait "$token_pid" || token_status=$?
rm -f "$token_log"
if [ "$token_status" -ne 0 ]; then
  echo "Getting the splunk token failed: run .devcontainer/get_splunk_token.sh again" >&2
  exit "$token_status"
fi

printf "\nSetup complete!\n"
