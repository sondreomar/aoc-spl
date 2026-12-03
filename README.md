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
- **Tests:** `uv run pytest` (backend) and `cd frontend && yarn test` (frontend logic).
- **Fake Advent of Code:** `python tests/fake_aoc.py --port 8765 [--wait 20] [--answer1 42]`
  serves made-up puzzles, inputs, stars and answer replies (too high/low hints, waits), so
  submitting can be tried without bothering the real site. Point the app at it with
  `base_url = http://localhost:8765` under `[aoc]` in `app/local/aoc.conf` (read on every request).
  Its inputs, caches, token and guesses go to `app/aoc/fake/`, apart from the real ones; remove
  the line to switch back.

## Workbench

The **Advent of Code** page (the app's start page, the Workbench) shows cards for the puzzle, your input and each example on the left and the
solution on the right; drag the handle between them to resize. Click a card's header to fold it to
one line (the puzzle to your answers, a run to its latest result). Width and folding are
remembered in the browser.

- **Puzzle:** the puzzle text and your accepted answers, styled like adventofcode.com (its colours
  and Source Code Pro, bundled from `@fontsource/source-code-pro`, SIL OFL). Your stars per day
  come from the year's calendar page (cached for 15 minutes) and show in the day picker and the
  title, and per year (from the events page) in the year picker. Completion lines, quiet asides
  and light actions in `[brackets]` follow the site too. After solving part 1, use **Refresh** to
  load part 2 and update the stars.
- **Solution:** an SPL editor for `solutions/YYYY/DD-P.spl`, with tabs for the two parts and
  **New variant…** in the variant menu for alternatives (`DD-P-name.spl`). Enter adds a line, Ctrl+S (or **Save**) saves
  and updates the saved searches, Ctrl+Enter (or **Run all**) runs, Shift+Enter (or **Run
  examples**) runs the examples, and Ctrl+/ comments out the
  selected lines with ```` ``` ```` as in Splunk's search bar (the key left of right Shift, Ctrl+'
  on Nordic keyboards). Ctrl+Space opens autocomplete (it doesn't pop up while typing). Unsaved
  changes are kept in the browser's storage, so they survive reloads.
- **Runs:** a card for your input and one per example, each with its latest result (✓/✗ against
  the expected answer, time, job) and the input next to its output. Your input is fetched
  automatically when you're logged in (once per day, as Advent of Code asks). **Run examples**
  runs every example, **Run all** your input and every example. Input and output boxes are up to 20 lines tall and scroll both ways; **Expand** shows
  them side by side on top of the page, scrolling together so grids stay aligned. The answer is the value of a `solution`
  field, if the rows that have one agree on it (one row with a value, or the same value on several,
  as `| eventstats sum(x) as solution` gives; different values are reported as ambiguous). Without
  a `solution` field, the result must be a single row with a single field (`_raw` counts too),
  such as `| stats sum(x)`, or there's no answer to check. For an example, every
  `inputaoc YYYY-DD.txt` for the day is swapped for the example's file in the search that's run;
  the saved file isn't changed.
- **Submitting:** until a part is answered, your input's card says **Unanswered** and, after a
  run, offers **Submit** with the answer. It asks first, showing your earlier guesses for the part
  and what they narrow the answer to, then shows Advent of Code's reply. Every guess is logged in
  `app/aoc/inputs/YYYY-DD-guesses.json` (gitignored) with its outcome, too high/low hint, wait and the site's message.
  An answer that's already been guessed, or is outside the bounds from too high/low hints, is
  marked ✗ and can't be submitted, nor can part 1's answer for part 2; during the wait after a
  wrong answer the button counts down.
  After a right answer, the puzzle, part 2 and the stars are fetched again.
- **Output:** shown as monospace text, one field at a time (a Field picker appears when there are
  several), up to 1000 rows. A multivalue field prints one value per line, so a grid shows as a
  grid: end the search early, e.g. with `| table grid`, to look at intermediate state. Results with
  more than one field also get a **Table** of all fields below: numbered rows, a header that stays
  in view, and the cells the answer comes from highlighted. Click the Input or Output label to fold
  both boxes, or Table to fold the table, in the card and in Expand (remembered per card).
- **Examples:** hover over a code block or inline code of at least 3 characters in the puzzle and click **+ Add as example**
  (on one that's already an example, the button names it), or use **+ New example** below
  the cards. Each example is for the part whose text it came from (**+ New example**: the part
  you're on), and only that part's examples are shown and run. **⋯** has **Use for part N too** /
  **Use for part N only**, and the other part's examples are listed under the cards, where a
  click uses one for this part too. Then fill in **Expected**, the answer the puzzle gives for it, for the part you're
  solving; **Save** appears once you change it or the input. **⋯** has **Delete example**. They're saved next to the inputs
  (gitignored).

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

Or use **Set token** (or **Change token** in the user menu) on the Workbench page, which writes the
same file. **Sign out** in that menu deletes it.

**Check it** (in the container):

```bash
curl -sk -u "admin:$SPLUNK_PASSWORD" "https://localhost:8089/services/aoc/session?refresh=1"
```

This returns `"status": "ok"` with your username, `"expired"` if adventofcode.com rejected the
token, or `"missing"` if there's no token file. When the token expires, repeat the steps above.
