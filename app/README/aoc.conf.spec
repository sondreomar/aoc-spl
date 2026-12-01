[paths]
repo_root = <string>
* Absolute path of the aoc-spl repository in the container.
* Set by .devcontainer/post_create.sh.

[aoc]
contact = <string>
* Contact address sent in the User-Agent of requests to adventofcode.com.
* Set by .devcontainer/post_create.sh from "git config user.email" when empty.

[leaderboards]
ids = <comma-separated list>
* Private leaderboard IDs shown on the leaderboard page.
