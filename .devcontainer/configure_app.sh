#!/bin/bash
# Sets this container's values in the app's local/aoc.conf through Splunk's REST API, which only
# changes the given keys, so values set from the UI (e.g. leaderboard IDs) survive a rebuild.
set -e

conf="https://localhost:8089/servicesNS/nobody/advent-of-code/configs/conf-aoc"
auth="admin:$SPLUNK_PASSWORD"

for _ in $(seq 60); do
  curl -sk -o /dev/null --fail -u "$auth" --max-time 5 https://localhost:8089/services/server/info && break
  echo "Waiting for Splunk..."
  sleep 5
done

curl -sk --fail-with-body -o /dev/null -u "$auth" "$conf/paths" --data-urlencode "repo_root=$PWD"
echo "repo_root = $PWD"

contact=$(curl -sk --fail-with-body -u "$auth" "$conf/aoc?output_mode=json" | jq -r '.entry[0].content.contact // ""')
if [ -z "$contact" ]; then
  # VS Code copies the host's .gitconfig in only after postCreateCommand, so on a new container
  # fall back to the GitHub account gh is logged in as: its public email, else its noreply address.
  contact=$(git config user.email || true)
  if [ -z "$contact" ]; then
    contact=$(gh api user --jq '.email // "\(.id)+\(.login)@users.noreply.github.com"' 2>/dev/null || true)
  fi
  if [ -n "$contact" ]; then
    curl -sk --fail-with-body -o /dev/null -u "$auth" "$conf/aoc" --data-urlencode "contact=$contact"
  else
    echo "No git user.email or gh login: set [aoc] contact in aoc.conf by hand"
  fi
fi
echo "contact = $contact"
