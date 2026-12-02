import threading

import aoc_lib
import pytest
from aoc_lib import AocError, Workbench, parse_answer_reply
from fake_aoc import FakeAoc, serve
from test_aoc_lib import TOKEN, Clock


def reply(text):
    return f"<html><body><main>\n<article><p>{text} <a href=\"/2025/day/1\">[Return to Day 1]</a></p></article>\n</main></body></html>"


@pytest.mark.parametrize(
    "text, outcome, hint, wait",
    [
        ("That's the right answer!  You are <span class=\"day-success\">one gold star</span> closer.", "correct", None, None),
        (
            "That's not the right answer; your answer is too high.  If you're stuck, make sure you're using "
            "the full input data.  Please wait one minute before trying again. (You guessed <code>99</code>.)",
            "wrong",
            "high",
            60,
        ),
        ("That's not the right answer; your answer is too low.  Please wait 2 minutes before trying again.", "wrong", "low", 120),
        (
            "That's not the right answer.  Because you have guessed incorrectly 6 times on this puzzle, "
            "please wait five minutes before trying again.",
            "wrong",
            None,
            300,
        ),
        (
            "You gave an answer too recently; you have to wait after submitting an answer before trying "
            "again.  You have 1m 3s left to wait.",
            "wait",
            None,
            63,
        ),
        ("You don't seem to be solving the right level.  Did you already complete it?", "wrong_level", None, None),
        # As in aocd's tests (github.com/wimglenn/advent-of-code-data), taken from real replies.
        (
            "That's not the right answer.  If you're stuck, there are some general tips on the "
            '<a href="/2015/about">about page</a>, or you can ask for hints on the '
            '<a href="https://www.reddit.com/r/adventofcode/" target="_blank">subreddit</a>.  Please wait '
            'one minute before trying again. (You guessed <span style="white-space:nowrap;"><code>WROOOONG</code>.)</span>',
            "wrong",
            None,
            60,
        ),
        (
            "You gave an answer too recently; you have to wait after submitting an answer before trying "
            "again.  You have 3m 30s left to wait.",
            "wait",
            None,
            210,
        ),
        ("Something new", "unknown", None, None),
    ],
)
def test_parse_answer_reply(text, outcome, hint, wait):
    result = parse_answer_reply(reply(text))
    assert (result["outcome"], result["hint"], result["wait_seconds"]) == (outcome, hint, wait)
    assert "Return to Day" not in result["message"] and "<" not in result["message"]


def test_parse_answer_reply_on_completing_a_day():
    page = (
        '<main>\n<article><p>That\'s the right answer!  You are <span class="day-success">one gold star</span> '
        "closer to collecting the present supplies.</p><p>You have completed Day 2! You can "
        '<span class="share">[Share<span class="share-content">on\n  <a href="https://bsky.app/x" '
        'target="_blank">Bluesky</a>\n  <a href="javascript:void(0);" onclick="return false;" '
        'target="_blank">Mastodon</a\n></span>]</span> this victory or <a href="/2026">[Return to Your '
        "Advent Calendar]</a>.</p></article>\n</main>"
    )
    assert parse_answer_reply(page)["message"] == (
        "That's the right answer! You are one gold star closer to collecting the present supplies. "
        "You have completed Day 2!"
    )


@pytest.fixture
def fake(tmp_path):
    """A Workbench talking to tests/fake_aoc.py, both on the same fake clock."""
    clock = Clock()
    fake = FakeAoc(wait=60, answers={1: "500", 2: "7"}, clock=clock)
    server = serve(fake)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    app = tmp_path / "app"
    (app / "local").mkdir(parents=True)
    (app / "local" / "aoc.conf").write_text(f"[aoc]\nbase_url = http://127.0.0.1:{server.server_port}\n")
    (app / "aoc" / "fake").mkdir(parents=True)
    (app / "aoc" / "fake" / "token").write_text(TOKEN)
    wb = Workbench(app, tmp_path / "real-token", clock=clock, sleep=clock.sleep)
    yield wb, clock
    server.shutdown()
    server.server_close()


def code(call):
    with pytest.raises(AocError) as e:
        call()
    return e.value.code


def test_fake_server_data_stays_apart(fake):
    wb, _ = fake
    assert wb.inputs == wb.app_dir / "aoc" / "fake" / "inputs"
    assert wb.token_file == wb.app_dir / "aoc" / "fake" / "token"


def test_submit_logs_guesses_and_narrows_the_answer(fake):
    wb, clock = fake
    result = wb.submit(2025, 1, 1, "600")
    assert (result["outcome"], result["hint"], result["wait_seconds"]) == ("wrong", "high", 60)

    # Checked here, without asking Advent of Code.
    assert code(lambda: wb.submit(2025, 1, 1, "400")) == "wait"
    clock.t += 61
    assert code(lambda: wb.submit(2025, 1, 1, "600")) == "guessed"
    assert code(lambda: wb.submit(2025, 1, 1, "700")) == "out_of_bounds"
    assert code(lambda: wb.submit(2025, 1, 1, "abc")) == "out_of_bounds"
    assert code(lambda: wb.submit(2025, 1, 2, "7")) == "part1_unsolved"
    assert code(lambda: wb.submit(2025, 1, 1, " ")) == "invalid"

    assert wb.submit(2025, 1, 1, "400")["hint"] == "low"
    clock.t += 61
    assert code(lambda: wb.submit(2025, 1, 1, "300")) == "out_of_bounds"
    assert wb.answers(2025, 1)["parts"]["1"] == {"low": "400", "high": "600"}

    assert wb.submit(2025, 1, 1, "500")["outcome"] == "correct"
    assert wb.puzzle(2025, 1)["answers"] == ["500"]  # fetched again
    assert code(lambda: wb.submit(2025, 1, 1, "500")) == "solved"
    assert code(lambda: wb.submit(2025, 1, 2, "500")) == "same_as_part1"
    log = wb.answers(2025, 1)["guesses"]
    assert [(g["answer"], g["outcome"]) for g in log] == [("600", "wrong"), ("400", "wrong"), ("500", "correct")]
    assert log[-1]["message"].startswith("That's the right answer!")


def test_wait_from_the_site_is_logged(fake):
    wb, clock = fake
    wb.submit(2025, 1, 1, "1")
    # Waiting is checked locally from the log, so clear it to get the site's "too recently".
    wb._guesses_path(2025, 1).unlink()
    result = wb.submit(2025, 1, 1, "2")
    assert result["outcome"] == "wait" and 50 < result["wait_seconds"] <= 60  # less the request spacing
    assert result["answers"]["wait_until"] is not None


def test_real_site_is_the_default(tmp_path):
    (tmp_path / "app").mkdir()
    wb = Workbench(tmp_path / "app", tmp_path / "token")
    assert wb.base_url == aoc_lib.BASE_URL
    assert wb.inputs == tmp_path / "app" / "aoc" / "inputs"


def test_logged_out_reply_means_an_expired_token(fake, monkeypatch):
    wb, _ = fake
    wb.puzzle(2025, 1)  # cached, so only the answer gets the logged-out page
    monkeypatch.setattr(wb, "transport", lambda *a: (200, b'<html><a href="/auth/login">[Log In]</a></html>'))
    assert code(lambda: wb.submit(2025, 1, 1, "1")) == "session_expired"
    assert wb.answers(2025, 1)["guesses"] == []
