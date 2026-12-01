# Advent of Code solutions with SPL

This repository contains my solutions to the [Advent of Code](https://adventofcode.com/) challenges using Splunk SPL (Search Processing Language).

## Development

Open the repository in the devcontainer. Setup builds the app, configures it and opens Splunk Web
at <http://localhost:8000> on the **Workbench** page.

- **Solutions:** `solutions/YYYY/DD-P.spl` (variants: `DD-P-<name>.spl`). On attach,
  `app/bin/render_app.py` turns them into saved searches and menu entries; re-run
  `.venv/bin/python app/bin/render_app.py` after adding files.
- **Inputs:** put puzzle inputs in `app/aoc/inputs/YYYY-DD.txt` and read them with `| inputaoc YYYY-DD.txt`.
- **Frontend:** the React pages live in `frontend/src/pages/<view>/` and build to
  `app/appserver/static/pages/<view>.js`. Run `cd frontend && yarn start` to rebuild on change,
  then reload the page; the bundle URL is versioned by file time, so Splunk's static cache doesn't
  get in the way.
- **Config:** `app/local/aoc.conf` (gitignored) holds the repo path, the contact address sent to
  adventofcode.com (from `git config user.email`) and leaderboard IDs. `.devcontainer/configure_app.sh`
  sets the first two.
- **Advent of Code login:** see [Advent of Code session token](#advent-of-code-session-token).
- **Backend:** `app/bin/aoc_rest.py` serves `/services/aoc/*` (Splunk Web:
  `/splunkd/__raw/services/aoc/*`) and talks to adventofcode.com; the logic is in
  `app/bin/aoc_lib.py`. Splunk keeps the handler process running, so restart Splunk
  (`/opt/splunk/bin/splunk restart`) after changing either file or `restmap.conf`. Errors are
  logged to `/opt/splunk/var/log/splunk/aoc_rest.log`.
- **Tests:** `uv run pytest`.

## Advent of Code session token

Advent of Code has no API tokens, so the app uses the `session` cookie from a logged-in browser
to fetch your puzzle inputs, accepted answers and private leaderboards. Puzzle text works without it.

**Get it:** log in at <https://adventofcode.com>, open the browser's developer tools and copy the
value of the `session` cookie for `adventofcode.com` (Chrome/Edge: Application → Cookies;
Firefox: Storage → Cookies). The **Expires** column there shows how long it's valid.

**Set it:** on the host, write it to `~/.config/aocd/token`:

```bash
mkdir -p ~/.config/aocd
read -rs token && printf '%s\n' "$token" > ~/.config/aocd/token && chmod 600 ~/.config/aocd/token
```

`read -rs` asks for the value without showing it or saving it in your shell history. A
`session=` prefix is accepted. The directory is mounted into the container at
`/opt/splunk/.config/aocd`, and the app reads the file on every request, so a new token works
at once, with no rebuild or restart.

**Check it** (in the container):

```bash
curl -sk -u "admin:$SPLUNK_PASSWORD" "https://localhost:8089/services/aoc/session?refresh=1"
```

This returns `"status": "ok"` with your username, `"expired"` if adventofcode.com rejected the
token, or `"missing"` if there's no token file. When the token expires, repeat the steps above.
