#!/bin/bash
set -e

printf "\nSetup GitHub CLI config...\n"
mkdir -p $SPLUNK_HOME/.config/gh
cp /tmp/gh-config-host/hosts.yml $SPLUNK_HOME/.config/gh/hosts.yml
chmod 600 $SPLUNK_HOME/.config/gh/hosts.yml

printf "\nSetup python environment...\n"
uv sync --locked --python $SPLUNK_HOME/bin/python3
uv pip install $(uv pip freeze | grep splunk-sdk) --target app/bin/lib

printf "\nGet splunk token...\n"
bash .devcontainer/get_splunk_token.sh

printf "\nConfigure app...\n"
bash .devcontainer/configure_app.sh

printf "\nBuild frontend...\n"
(cd frontend && yarn install --frozen-lockfile && yarn build)

printf "\nSetup complete!\n"
