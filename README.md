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
- **Advent of Code login:** put your `session` cookie in `~/.config/aocd/token` on the host; the
  directory is mounted into the container.
- **Backend:** `app/bin/aoc_rest.py` serves `/services/aoc/*` (Splunk Web:
  `/splunkd/__raw/services/aoc/*`) and talks to adventofcode.com; the logic is in
  `app/bin/aoc_lib.py`. Splunk keeps the handler process running, so restart Splunk
  (`/opt/splunk/bin/splunk restart`) after changing either file or `restmap.conf`. Errors are
  logged to `/opt/splunk/var/log/splunk/aoc_rest.log`.
- **Tests:** `uv run pytest`.

