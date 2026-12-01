[paths]
repo_root = <string>
* Absolute path of the aoc-spl repository in the container.
* Set by .devcontainer/post_create.sh.

[aoc]
contact = <string>
* Contact address sent in the User-Agent of requests to adventofcode.com.
* Set by .devcontainer/post_create.sh from "git config user.email" when empty.

base_url = <url>
* For development only: a fake Advent of Code (tests/fake_aoc.py), e.g. http://localhost:8765,
  used for every request instead of https://adventofcode.com. Empty: the real site.
* With a fake server, inputs, caches, guesses and the session token live in app/aoc/fake/
  instead, so the real ones are never touched. Read on every request: no restart needed.

[leaderboards]
ids = <comma-separated list>
* Private leaderboard IDs shown on the leaderboard page.
