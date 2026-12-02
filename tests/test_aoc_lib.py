import datetime as dt
import json
import os
from pathlib import Path

import aoc_lib
import pytest
from aoc_lib import AocError, Workbench

FIXTURES = Path(__file__).parent / "fixtures"
TOKEN = "ab" * 64
# 2025-12-10 12:00 UTC: 2025 days 1-10 are unlocked.
NOW = dt.datetime(2025, 12, 10, 12, tzinfo=dt.timezone.utc).timestamp()


class Clock:
    def __init__(self, t=NOW):
        self.t = t
        self.slept = []

    def __call__(self):
        return self.t

    def sleep(self, seconds):
        self.slept.append(seconds)
        self.t += seconds


class Transport:
    """Answers requests from a {path: (status, body)} map and records them."""

    def __init__(self, responses=None):
        self.responses = responses or {}
        self.requests = []

    def __call__(self, method, url, headers, data):
        path = url[len(aoc_lib.BASE_URL) :]
        self.requests.append((method, path, headers))
        status, body = self.responses[path]
        return status, body.encode() if isinstance(body, str) else body


def fixture(name):
    return (FIXTURES / name).read_text()


@pytest.fixture
def app(tmp_path):
    app = tmp_path / "app"
    (app / "default").mkdir(parents=True)
    (app / "local").mkdir()
    (app / "default" / "aoc.conf").write_text(
        "# defaults\n[paths]\nrepo_root =\n\n[aoc]\ncontact =\n"
    )
    (app / "local" / "aoc.conf").write_text(
        f"[paths]\nrepo_root = {tmp_path / 'repo'}\n\n[aoc]\ncontact = me@example.com\n"
    )
    return app


@pytest.fixture
def clock():
    return Clock()


@pytest.fixture
def transport():
    return Transport()


@pytest.fixture
def token_file(tmp_path):
    return tmp_path / "aocd" / "token"


@pytest.fixture
def wb(app, token_file, transport, clock):
    return Workbench(
        app, token_file, transport=transport, clock=clock, sleep=clock.sleep
    )


def logged_in(token_file):
    token_file.parent.mkdir(parents=True, exist_ok=True)
    token_file.write_text(f"session={TOKEN}\n")


# --- Days, names and config ---


@pytest.mark.parametrize(
    "year, day, ok",
    [
        (2024, 25, True),
        (2024, 26, False),
        (2025, 12, True),
        (2025, 13, False),
        (2014, 1, False),
        (2026, 1, False),
    ],
)
def test_day_ranges(year, day, ok):
    now = dt.datetime(2026, 1, 1, tzinfo=dt.timezone.utc)
    if ok:
        aoc_lib.check_day(year, day, now)
    else:
        with pytest.raises(AocError):
            aoc_lib.check_day(year, day, now)


def test_unlocks_at_midnight_utc_minus_5():
    before = dt.datetime(2025, 12, 3, 4, 59, 59, tzinfo=dt.timezone.utc)
    with pytest.raises(AocError) as e:
        aoc_lib.check_day(2025, 3, before)
    assert e.value.code == "locked"
    aoc_lib.check_day(2025, 3, before + dt.timedelta(seconds=1))


def test_names_fit_the_inputaoc_filename_check():
    inputaoc = r"^[\w,\s-]+(\.[\w,\s-]+)?$"
    for name in (aoc_lib.input_name(2025, 1), aoc_lib.input_name(2025, 1, 12)):
        assert __import__("re").match(inputaoc, name)
    assert aoc_lib.input_name(2025, 1, 3) == "2025-01-example-3.txt"
    assert aoc_lib.solution_name(4, 1, "alt") == "04-1-alt.spl"


@pytest.mark.parametrize("variant", ["../x", "Alt", "a/b", ""])
def test_rejects_bad_variants(wb, variant):
    with pytest.raises(AocError):
        wb.read_solution(2025, 1, 1, variant)


def test_local_conf_overrides_default(wb, tmp_path):
    assert wb.repo_root == str(tmp_path / "repo")
    assert wb.user_agent() == "github.com/sondreomar/aoc-spl by me@example.com"


# --- Puzzle extraction ---


def test_parse_solved_puzzle():
    puzzle = aoc_lib.parse_puzzle(fixture("puzzle-solved.html"))
    assert puzzle["title"] == "Made & Up"
    assert len(puzzle["parts"]) == 2
    assert puzzle["parts"][0].startswith("<h2>--- Day 3")
    assert 'title="hover text"' in puzzle["parts"][0]
    assert puzzle["answers"] == ["42", "<84>"]
    assert puzzle["user"] == {"name": "Example & User", "stars": 6}


def test_parse_logged_out_puzzle():
    puzzle = aoc_lib.parse_puzzle(fixture("puzzle-logged-out.html"))
    assert len(puzzle["parts"]) == 1
    assert puzzle["answers"] == []
    assert puzzle["user"] is None


def test_puzzle_is_cached_until_refresh(wb, transport, token_file):
    logged_in(token_file)
    transport.responses["/2025/day/3"] = (200, fixture("puzzle-solved.html"))
    assert wb.puzzle(2025, 3)["answers"] == ["42", "<84>"]
    wb.puzzle(2025, 3)
    assert len(transport.requests) == 1
    wb.puzzle(2025, 3, refresh=True)
    assert len(transport.requests) == 2
    _, _, headers = transport.requests[0]
    assert headers["Cookie"] == f"session={TOKEN}"
    assert "me@example.com" in headers["User-Agent"]


def test_locked_puzzle_is_not_requested(wb, transport):
    with pytest.raises(AocError) as e:
        wb.puzzle(2025, 11)
    assert e.value.code == "locked"
    assert transport.requests == []


# --- Rate limit ---


def test_requests_are_spaced_out(wb, transport, clock, token_file):
    logged_in(token_file)
    transport.responses["/2025/day/1"] = (200, fixture("puzzle-solved.html"))
    transport.responses["/2025/day/2"] = (200, fixture("puzzle-solved.html"))
    wb.puzzle(2025, 1)
    clock.t += 1
    wb.puzzle(2025, 2)
    assert clock.slept == [pytest.approx(aoc_lib.MIN_INTERVAL - 1)]


def test_rate_limit_is_shared_between_instances(app, token_file, transport, clock):
    # Separate Workbench objects stand in for separate handler processes: the state is on disk.
    logged_in(token_file)
    transport.responses["/2025/day/1"] = (200, fixture("puzzle-solved.html"))
    transport.responses["/2025/day/2"] = (200, fixture("puzzle-solved.html"))
    Workbench(
        app, token_file, transport=transport, clock=clock, sleep=clock.sleep
    ).puzzle(2025, 1)
    Workbench(
        app, token_file, transport=transport, clock=clock, sleep=clock.sleep
    ).puzzle(2025, 2)
    assert clock.slept == [pytest.approx(aoc_lib.MIN_INTERVAL)]


def _timed_request(app, token_file, log):
    import time

    def transport(method, url, headers, data):
        start = time.time()
        time.sleep(0.2)
        with open(log, "a") as f:
            f.write(f"{start} {time.time()}\n")
        return 200, b""

    Workbench(app, token_file, transport=transport)._request("GET", "/2025", None)


def test_requests_dont_overlap_across_processes(app, token_file, tmp_path, monkeypatch):
    import multiprocessing

    monkeypatch.setattr(aoc_lib, "MIN_INTERVAL", 0.3)
    log = tmp_path / "requests.log"
    ctx = multiprocessing.get_context("fork")
    procs = [
        ctx.Process(target=_timed_request, args=(app, token_file, log))
        for _ in range(3)
    ]
    for p in procs:
        p.start()
    for p in procs:
        p.join(10)
        assert p.exitcode == 0
    spans = sorted(
        tuple(map(float, line.split())) for line in log.read_text().splitlines()
    )
    assert len(spans) == 3
    for (_, end), (start, _) in zip(spans, spans[1:]):
        assert (
            start >= end + 0.3 - 0.05
        )  # The next request starts MIN_INTERVAL after the previous one.


# --- Session ---


def test_session_missing(wb, transport):
    assert wb.session()["status"] == "missing"
    assert transport.requests == []


def test_session_ok_is_cached_per_token(wb, transport, token_file):
    logged_in(token_file)
    transport.responses["/2025"] = (200, fixture("puzzle-solved.html"))
    assert wb.session() == {
        "status": "ok",
        "user": {"name": "Example & User", "stars": 6},
    }
    wb.session()
    assert len(transport.requests) == 1
    token_file.write_text("cd" * 64)
    wb.session()
    assert len(transport.requests) == 2


def test_session_expired_when_token_is_rejected(wb, transport, token_file):
    logged_in(token_file)
    transport.responses["/2025"] = (500, "Internal Server Error")
    assert wb.session() == {"status": "expired"}


def test_rejected_token_is_not_sent_again(wb, transport, token_file):
    logged_in(token_file)
    transport.responses["/2025"] = (500, "Internal Server Error")
    transport.responses["/2025/day/1"] = (200, fixture("puzzle-logged-out.html"))
    wb.session()
    with pytest.raises(AocError) as e:
        wb.download_input(2025, 1)
    assert e.value.code == "session_expired"
    wb.puzzle(2025, 1)
    assert [(path, "Cookie" in headers) for _, path, headers in transport.requests] == [
        ("/2025", True),
        ("/2025/day/1", False),
    ]


def test_server_error_without_token_is_upstream(wb, transport):
    transport.responses["/2025/day/1"] = (500, "Internal Server Error")
    with pytest.raises(AocError) as e:
        wb.puzzle(2025, 1)
    assert e.value.code == "upstream"


def test_session_expired_when_page_is_logged_out(wb, transport, token_file):
    logged_in(token_file)
    transport.responses["/2025"] = (200, fixture("puzzle-logged-out.html"))
    assert wb.session()["status"] == "expired"


def test_save_token(wb, transport, token_file):
    transport.responses["/2025"] = (200, fixture("puzzle-solved.html"))
    assert wb.save_token(f" session={TOKEN} ")["status"] == "ok"
    assert token_file.read_text() == TOKEN + "\n"
    assert oct(token_file.stat().st_mode & 0o777) == "0o600"


def test_delete_token_signs_out(wb, transport, token_file):
    logged_in(token_file)
    assert wb.delete_token()["status"] == "missing"
    assert not token_file.exists()
    assert wb.delete_token()["status"] == "missing"


def test_save_token_rejects_garbage(wb):
    with pytest.raises(AocError):
        wb.save_token("not a token")


# --- Inputs ---


def test_download_input_once(wb, transport, token_file, app):
    logged_in(token_file)
    transport.responses["/2025/day/1/input"] = (200, "L1\nR2\n")
    assert wb.download_input(2025, 1) == {
        "exists": True,
        "name": "2025-01.txt",
        "bytes": 6,
        "lines": 2,
        "downloaded": True,
    }
    assert (app / "aoc" / "inputs" / "2025-01.txt").read_text() == "L1\nR2\n"
    assert wb.download_input(2025, 1)["downloaded"] is False
    assert len(transport.requests) == 1
    assert "text" not in wb.input_info(2025, 1)
    assert wb.input_info(2025, 1, content=True)["text"] == "L1\nR2\n"


def test_download_input_needs_a_token(wb, transport):
    with pytest.raises(AocError) as e:
        wb.download_input(2025, 1)
    assert e.value.code == "session_missing"
    assert transport.requests == []


@pytest.mark.parametrize("status", [400, 500, 302])
def test_download_input_with_expired_session(wb, transport, token_file, status):
    logged_in(token_file)
    transport.responses["/2025/day/1/input"] = (status, "Puzzle inputs differ by user.")
    with pytest.raises(AocError) as e:
        wb.download_input(2025, 1)
    assert e.value.code == "session_expired"
    assert (
        wb.session()["status"] == "expired"
    )  # Remembered without asking adventofcode.com again.
    assert len(transport.requests) == 1


# --- Examples ---


def test_examples_roundtrip(wb, app):
    first = wb.save_example(
        2025, 1, None, {"input": "1 2\n3 4", "part1": 10, "part2": " "}
    )
    assert first["n"] == 1
    assert first["input"] == "1 2\n3 4\n"
    assert (first["part1"], first["part2"]) == ("10", None)
    second = wb.save_example(2025, 1, None, {"input": "x", "part2": "7"})
    assert second["n"] == 2
    wb.save_example(2025, 1, 1, {"input": "changed", "part1": "11"})
    assert [(e["n"], e["input"], e["part1"]) for e in wb.examples(2025, 1)] == [
        (1, "changed\n", "11"),
        (2, "x\n", None),
    ]
    wb.delete_example(2025, 1, 1)
    assert [e["n"] for e in wb.examples(2025, 1)] == [2]
    assert sorted(p.name for p in (app / "aoc" / "inputs").iterdir()) == [
        "2025-01-example-2.json",
        "2025-01-example-2.txt",
    ]


def test_example_needs_input(wb):
    with pytest.raises(AocError):
        wb.save_example(2025, 1, None, {"input": "  "})


def test_example_parts(wb, app):
    assert wb.save_example(2025, 1, None, {"input": "a"})["parts"] == [1, 2]
    assert wb.save_example(2025, 1, None, {"input": "b", "parts": [2]})["parts"] == [2]
    # Replacing without parts keeps them.
    assert wb.save_example(2025, 1, 2, {"input": "c"})["parts"] == [2]
    assert wb.save_example(2025, 1, 2, {"input": "c", "parts": [2, 1]})["parts"] == [1, 2]
    for bad in ([], [3], ["1"], [True], "1"):
        with pytest.raises(AocError):
            wb.save_example(2025, 1, 1, {"input": "a", "parts": bad})
    # Without parts (e.g. a hand-written answers file), it's for both.
    (app / "aoc" / "inputs" / "2025-01-example-1.json").write_text('{"part1": "3"}')
    assert wb.examples(2025, 1)[0]["parts"] == [1, 2]


def test_examples_dont_include_other_days(wb):
    wb.save_example(2025, 1, None, {"input": "a"})
    wb.save_example(2025, 10, None, {"input": "b"})
    assert [e["input"] for e in wb.examples(2025, 1)] == ["a\n"]


# --- Solutions ---


def test_solutions_listing(wb, tmp_path):
    year = tmp_path / "repo" / "solutions" / "2024"
    year.mkdir(parents=True)
    for name in (
        "01-1.spl",
        "04-1-alt.spl",
        "04-1.spl",
        "2024.splnb",
        "notes.spl",
        "12-01.spl",
    ):
        (year / name).write_text("| makeresults\n")
    assert [s["name"] for s in wb.solutions(2024)] == [
        "01-1.spl",
        "04-1.spl",
        "04-1-alt.spl",
    ]
    assert wb.solutions(2024)[2] == {
        "day": 4,
        "part": 1,
        "variant": "alt",
        "name": "04-1-alt.spl",
    }


def test_solution_roundtrip(wb, tmp_path):
    with pytest.raises(AocError) as e:
        wb.read_solution(2025, 2, 1)
    assert e.value.status == 404
    assert wb.write_solution(2025, 2, 1, None, "| inputaoc 2025-02.txt") == {
        "name": "2025/02-1.spl"
    }
    assert (
        tmp_path / "repo" / "solutions" / "2025" / "02-1.spl"
    ).read_text() == "| inputaoc 2025-02.txt\n"
    assert wb.read_solution(2025, 2, 1)["spl"] == "| inputaoc 2025-02.txt\n"


def test_variant_rename_and_delete(wb, tmp_path):
    year = tmp_path / "repo" / "solutions" / "2025"
    wb.write_solution(2025, 2, 1, None, "| main")
    wb.write_solution(2025, 2, 1, "alt", "| alt")
    wb.write_solution(2025, 2, 1, "taken", "| taken")
    with pytest.raises(AocError) as e:
        wb.rename_solution(2025, 2, 1, "alt", "taken")
    assert e.value.status == 409
    for bad in ("", "Bad", None):
        with pytest.raises(AocError) as e:
            wb.rename_solution(2025, 2, 1, "alt", bad)
        assert e.value.status == 400
    assert wb.rename_solution(2025, 2, 1, "alt", "fast") == {"name": "2025/02-1-fast.spl"}
    assert not (year / "02-1-alt.spl").exists()
    assert wb.read_solution(2025, 2, 1, "fast")["spl"] == "| alt\n"

    assert wb.delete_solution(2025, 2, 1, "fast") == {"name": "2025/02-1-fast.spl"}
    assert not (year / "02-1-fast.spl").exists()
    with pytest.raises(AocError) as e:
        wb.delete_solution(2025, 2, 1, "fast")
    assert e.value.status == 404
    # The main solution is never deleted or renamed.
    for action in (
        lambda: wb.delete_solution(2025, 2, 1, None),
        lambda: wb.rename_solution(2025, 2, 1, None, "x"),
    ):
        with pytest.raises(AocError) as e:
            action()
        assert e.value.status == 400
    assert (year / "02-1.spl").exists()


def test_written_files_ignore_a_strict_umask(wb, tmp_path):
    old = os.umask(0o077)
    try:
        wb.write_solution(2025, 2, 1, None, "| makeresults")
    finally:
        os.umask(old)
    path = tmp_path / "repo" / "solutions" / "2025" / "02-1.spl"
    assert oct(path.stat().st_mode & 0o777) == "0o644"


def test_solutions_need_repo_root(app, token_file):
    (app / "local" / "aoc.conf").write_text("[paths]\nrepo_root =\n")
    with pytest.raises(AocError) as e:
        Workbench(app, token_file).solutions(2025)
    assert e.value.code == "not_configured"


def test_render_reports_failures(wb, tmp_path):
    with pytest.raises(AocError) as e:
        wb.render()  # tmp_path/repo has no .venv
    assert e.value.code == "render_failed"


def test_render_runs_render_app(wb, tmp_path):
    repo = tmp_path / "repo"
    (repo / ".venv" / "bin").mkdir(parents=True)
    (repo / ".venv" / "bin" / "python").symlink_to(
        os.path.realpath(__import__("sys").executable)
    )
    script = repo / "app" / "bin" / "render_app.py"
    script.parent.mkdir(parents=True)
    script.write_text(
        "import os, sys\nopen('rendered', 'w').write(' '.join(sys.argv[1:]))\n"
    )
    wb.render()
    assert (repo / "rendered").read_text() == "--no-reload"


# --- Leaderboards ---


def test_leaderboard_is_cached_for_15_minutes(wb, transport, clock, token_file):
    logged_in(token_file)
    transport.responses["/2025/leaderboard/private/view/123.json"] = (
        200,
        json.dumps({"members": {}}),
    )
    assert wb.leaderboard(2025, "123")["leaderboard"] == {"members": {}}
    clock.t += aoc_lib.LEADERBOARD_MAX_AGE - 1
    wb.leaderboard(2025, "123")
    assert len(transport.requests) == 1
    clock.t += 2
    wb.leaderboard(2025, "123")
    assert len(transport.requests) == 2


def test_leaderboard_redirect_is_not_cached(wb, transport, token_file, app):
    logged_in(token_file)
    transport.responses["/2025/leaderboard/private/view/123.json"] = (302, "")
    with pytest.raises(AocError) as e:
        wb.leaderboard(2025, "123")
    assert e.value.code == "leaderboard_unavailable"
    assert not (app / "aoc" / "cache" / "leaderboard-2025-123.json").exists()


def test_leaderboard_id_is_validated(wb, token_file):
    logged_in(token_file)
    with pytest.raises(AocError):
        wb.leaderboard(2025, "../x")


# --- Stars ---

CALENDAR = """
<a aria-label="Day 1, two stars" href="/2024/day/1" class="calendar-day1 calendar-verycomplete">
<a aria-label="Day 2, one star" href="/2024/day/2" class="calendar-day2 calendar-complete">
<a aria-label="Day 3" href="/2024/day/3" class="calendar-day3">
"""


def test_stars_from_the_calendar(wb, transport, token_file):
    logged_in(token_file)
    transport.responses["/2024"] = (200, CALENDAR)
    assert wb.stars(2024) == {"stars": {"1": 2, "2": 1}, "logged_in": True}
    wb.stars(2024)
    assert len(transport.requests) == 1  # cached
    wb.stars(2024, refresh=True)
    assert len(transport.requests) == 2


def test_stars_logged_out(wb, transport):
    assert wb.stars(2024) == {"stars": {}, "logged_in": False}
    assert transport.requests == []


EVENTS = """
<div class="eventlist-event"><a href="/">[2026]</a> <span class="star-count"> 2*</span> <span class="quiet">/ 24*</span></div>
<div class="eventlist-event"><a href="/2025">[2025]</a> <span class="star-count">24*</span> <span class="quiet">/ 24*</span></div>
<div class="eventlist-event"><a href="/2024">[2024]</a> <span class="star-count">27*</span> <span class="quiet">/ 50*</span></div>
<div class="eventlist-event"><a href="/2023">[2023]</a>          </div>
"""


def test_stars_per_year_from_the_events_page(wb, transport, token_file, clock):
    logged_in(token_file)
    year = wb.now().year if wb.now().month == 12 else wb.now().year - 1
    transport.responses[f"/{year}/events"] = (200, EVENTS)
    assert wb.events() == {"stars": {"2024": 27, "2025": 24, "2026": 2}, "logged_in": True}
    wb.events()
    assert len(transport.requests) == 1  # cached
