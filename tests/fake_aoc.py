"""A fake adventofcode.com for developing and testing the workbench, without bothering the real one.

    python tests/fake_aoc.py --port 8765 [--wait 5] [--answer1 42]

Serves puzzle pages (made-up text in the shape of the real ones), inputs, calendars, the events
page and answers, with the state (solved parts, wrong guesses, waits) in memory. Any session
cookie is accepted. Part 1's answer is the sum of the input's numbers, part 2's the sum of their
squares, unless --answer1/--answer2 say otherwise.
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import random
import re
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HINTS = 4  # Wrong answers that get "too high/low"; after that, and from then on, a longer wait.
WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"]
SUFFIX = (
    "If you're stuck, make sure you're using the full input data; there are also some general "
    'tips on the <a href="/{year}/about">about page</a>, or you can ask for hints on the '
    '<a href="https://www.reddit.com/r/adventofcode/" target="_blank">subreddit</a>.'
)


def numbers(year: int, day: int) -> list:
    rng = random.Random(year * 100 + day)
    return [rng.randint(1, 999) for _ in range(200)]


def duration(seconds: int) -> str:
    if seconds % 60:
        return f"{seconds} seconds"
    minutes = seconds // 60
    return f"{WORDS[minutes] if minutes < len(WORDS) else minutes} minute{'s' if minutes > 1 else ''}"


class FakeAoc:
    def __init__(self, wait: int = 60, answers: dict | None = None, clock=time.time):
        self.wait = wait
        self.answers = answers or {}
        self.clock = clock
        self.lock = threading.Lock()
        self.solved = {}  # (year, day) -> parts solved
        self.wrong = {}  # (year, day) -> wrong answers
        self.wait_until = {}  # (year, day) -> time

    def answer(self, year: int, day: int, part: int) -> str:
        if part in self.answers:
            return self.answers[part]
        return str(sum(n ** part for n in numbers(year, day)))

    def stars(self) -> int:
        return sum(self.solved.values())

    # --- Pages ---

    def page(self, body: str, logged_in: bool, title: str = "Advent of Code") -> bytes:
        user = (
            f'<div class="user">Fake User <span class="star-count">{self.stars()}*</span></div>'
            if logged_in
            else ""
        )
        return (
            f'<!DOCTYPE html>\n<html lang="en-us">\n<head><title>{title}</title></head>\n<body>\n'
            f'<header><div><h1 class="title-global"><a href="/">Advent of Code</a></h1>{user}</div></header>\n'
            f"<main>\n{body}\n</main>\n</body>\n</html>\n"
        ).encode()

    def puzzle(self, year: int, day: int, logged_in: bool) -> bytes:
        solved = self.solved.get((year, day), 0) if logged_in else 0
        example = [12, 7, 30]
        parts = [
            f'<article class="day-desc"><h2>--- Day {day}: Fake Numbers ---</h2>'
            "<p>The elves wrote <em>numbers</em> on a list, one per line. For example:</p>"
            f"<pre><code>{chr(10).join(map(str, example))}\n</code></pre>"
            f"<p>Their sum is <code><em>{sum(example)}</em></code>. "
            '<span title="Not a real puzzle">What is the sum of the numbers on your list?</span></p>'
            "</article>"
        ]
        if solved >= 1:
            parts.append(f"<p>Your puzzle answer was <code>{html.escape(self.answer(year, day, 1))}</code>.</p>")
            parts.append(
                '<article class="day-desc"><h2 id="part2">--- Part Two ---</h2>'
                "<p>Now square every number first. In the example, that gives "
                f"<code><em>{sum(n * n for n in example)}</em></code>.</p>"
                "<p>What is the sum of the squares?</p></article>"
            )
        if solved >= 2:
            parts.append(f"<p>Your puzzle answer was <code>{html.escape(self.answer(year, day, 2))}</code>.</p>")
            parts.append('<p class="day-success">Both parts of this puzzle are complete! They provide two gold stars: **</p>')
        elif logged_in:
            parts.append(
                f'<form method="post" action="{day}/answer"><input type="hidden" name="level" value="{solved + 1}"/>'
                '<p>Answer: <input type="text" name="answer" autocomplete="off"/> '
                '<input type="submit" value="[Submit]"/></p></form>'
            )
        return self.page("\n".join(parts), logged_in, f"Day {day} - Advent of Code {year}")

    def calendar(self, year: int, logged_in: bool) -> bytes:
        days = 12 if year >= 2025 else 25
        links = []
        for day in range(1, days + 1):
            stars = self.solved.get((year, day), 0)
            label = f"Day {day}" + {0: "", 1: ", one star", 2: ", two stars"}[stars]
            links.append(f'<a aria-label="{label}" href="/{year}/day/{day}" class="calendar-day{day}">')
        return self.page('<pre class="calendar">\n' + "\n".join(links) + "\n</pre>", logged_in)

    def events(self, logged_in: bool) -> bytes:
        rows = []
        for year in range(dt.date.today().year, 2014, -1):
            stars = sum(n for (y, _), n in self.solved.items() if y == year)
            count = f' <span class="star-count">{stars}*</span>' if stars else ""
            rows.append(f'<div class="eventlist-event"><a href="/{year}">[{year}]</a>{count}</div>')
        return self.page("<article>\n" + "\n".join(rows) + "\n</article>", logged_in)

    def reply(self, year: int, day: int, text: str) -> bytes:
        back = f' <a href="/{year}/day/{day}">[Return to Day {day}]</a>'
        return self.page(f"<article><p>{text}{back}</p></article>", True, f"Day {day} - Advent of Code {year}")

    def post_answer(self, year: int, day: int, level: int, guess: str) -> bytes:
        key = (year, day)
        with self.lock:
            now = self.clock()
            left = self.wait_until.get(key, 0) - now
            if left > 0:
                left = int(-(-left // 1))
                minutes = f"{left // 60}m " if left >= 60 else ""
                return self.reply(
                    year,
                    day,
                    "You gave an answer too recently; you have to wait after submitting an answer "
                    f"before trying again.  You have {minutes}{left % 60}s left to wait.",
                )
            solved = self.solved.get(key, 0)
            if level != solved + 1:
                return self.reply(year, day, "You don't seem to be solving the right level.  Did you already complete it?")
            correct = self.answer(year, day, level)
            if guess.strip() == correct:
                self.solved[key] = level
                self.wrong[key] = 0
                stars = "one gold star" if level == 1 else "two gold stars"
                more = (
                    f'<a href="/{year}/day/{day}#part2">[Continue to Part Two]</a>'
                    if level == 1
                    else f'</p><p>You have completed Day {day}! You can <span class="share">[Share'
                    '<span class="share-content">on\n  <a href="https://bsky.app/" target="_blank">Bluesky</a'
                    f'\n></span>]</span> this victory or <a href="/{year}">[Return to Your Advent Calendar]</a>.'
                )
                return self.reply(
                    year, day, f'That\'s the right answer!  You are <span class="day-success">{stars}</span> closer. {more}'
                )
            wrong = self.wrong[key] = self.wrong.get(key, 0) + 1
            hint = ""
            if wrong <= HINTS and re.fullmatch(r"-?\d+", guess.strip()) and re.fullmatch(r"-?\d+", correct):
                hint = "; your answer is too " + ("high" if int(guess) > int(correct) else "low")
            wait = self.wait if wrong <= HINTS else 5 * self.wait
            self.wait_until[key] = now + wait
            why = (
                f"Please wait {duration(wait)} before trying again."
                if wrong <= HINTS
                else f"Because you have guessed incorrectly {wrong} times on this puzzle, "
                f"please wait {duration(wait)} before trying again."
            )
            guessed = f'(You guessed <span style="white-space:nowrap;"><code>{html.escape(guess)}</code>.)</span>'
            return self.reply(
                year, day, f"That's not the right answer{hint}.  {SUFFIX.format(year=year)}  {why} {guessed}"
            )


class Handler(BaseHTTPRequestHandler):
    fake: FakeAoc

    def _logged_in(self) -> bool:
        return bool(re.search(r"(^|;\s*)session=[0-9a-f]+", self.headers.get("Cookie", "")))

    def _send(self, status: int, body: bytes, content_type: str = "text/html; charset=utf-8") -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path.rstrip("/")
        logged_in = self._logged_in()
        if m := re.fullmatch(r"/(\d{4})/day/(\d{1,2})/input", path):
            if not logged_in:
                return self._send(400, b"Puzzle inputs differ by user.  Please log in to get your puzzle input.\n")
            text = "".join(f"{n}\n" for n in numbers(int(m[1]), int(m[2])))
            return self._send(200, text.encode(), "text/plain")
        if m := re.fullmatch(r"/(\d{4})/day/(\d{1,2})", path):
            return self._send(200, self.fake.puzzle(int(m[1]), int(m[2]), logged_in))
        if re.fullmatch(r"/\d{4}/events", path):
            return self._send(200, self.fake.events(logged_in))
        if m := re.fullmatch(r"/(\d{4})", path):
            return self._send(200, self.fake.calendar(int(m[1]), logged_in))
        self._send(404, b"404 Not Found\n")

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        m = re.fullmatch(r"/(\d{4})/day/(\d{1,2})/answer", path)
        if not m:
            return self._send(404, b"404 Not Found\n")
        if not self._logged_in():
            self.send_response(302)
            self.send_header("Location", "/auth/login")
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length") or 0)
        form = urllib.parse.parse_qs(self.rfile.read(length).decode())
        level = int((form.get("level") or ["1"])[0])
        guess = (form.get("answer") or [""])[0]
        self._send(200, self.fake.post_answer(int(m[1]), int(m[2]), level, guess))

    def log_message(self, format, *args):
        if self.server.verbose:
            super().log_message(format, *args)


def serve(fake: FakeAoc, port: int = 0, verbose: bool = False) -> ThreadingHTTPServer:
    """A server for `fake` on localhost (port 0: a free one); call serve_forever() on it."""
    handler = type("FakeHandler", (Handler,), {"fake": fake})
    server = ThreadingHTTPServer(("127.0.0.1", port), handler)
    server.verbose = verbose
    return server


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--wait", type=int, default=60, help="seconds to wait after a wrong answer (default 60)")
    parser.add_argument("--answer1", help="part 1's answer for every day")
    parser.add_argument("--answer2", help="part 2's answer for every day")
    args = parser.parse_args()
    answers = {part: value for part, value in ((1, args.answer1), (2, args.answer2)) if value is not None}
    server = serve(FakeAoc(wait=args.wait, answers=answers), args.port, verbose=True)
    print(f"Fake Advent of Code on http://localhost:{args.port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
