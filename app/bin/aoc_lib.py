"""Advent of Code workbench logic for aoc_rest.py.

Plain Python with no Splunk imports, so the tests can import it. Every path is built here from
validated values, never taken from a request.
"""

from __future__ import annotations

import configparser
import contextlib
import datetime as dt
import fcntl
import hashlib
import html
import json
import os
import re
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Callable, Optional

BASE_URL = "https://adventofcode.com"
REPO_URL = "github.com/sondreomar/aoc-spl"
FIRST_YEAR = 2015
UNLOCK_UTC_HOUR = (
    5  # Puzzles unlock at midnight UTC-5 (no daylight saving time in December).
)
MIN_INTERVAL = (
    3.0  # Seconds between requests to adventofcode.com, across all handler processes.
)
LEADERBOARD_MAX_AGE = (
    15 * 60
)  # Advent of Code asks for at most one request per 15 minutes.
SESSION_MAX_AGE = 10 * 60
CALENDAR_MAX_AGE = 15 * 60
MAX_EXAMPLES = 99
MAX_ANSWER = 100  # characters
WRONG_WAIT = 60  # Seconds Advent of Code makes you wait after a wrong answer, at least.

TOKEN_RE = re.compile(r"^[0-9a-f]{32,256}$")
VARIANT_RE = re.compile(r"^[a-z0-9]+$")
BOARD_RE = re.compile(r"^[0-9]{1,12}$")
SOLUTION_RE = re.compile(r"^(\d{2})-([12])(?:-([a-z0-9]+))?\.spl$")
ARTICLE_RE = re.compile(r'<article class="day-desc">(.*?)</article>', re.DOTALL)
ANSWER_RE = re.compile(r"Your puzzle answer was <code>(.*?)</code>", re.DOTALL)
TITLE_RE = re.compile(r"<h2>--- Day \d+: (.*?) ---</h2>")
USER_RE = re.compile(r'<div class="user">(.*?)</div>', re.DOTALL)
STARS_RE = re.compile(r'<span class="star-count">(\d+)\*</span>')

# (method, url, headers, data) -> (status, body)
Transport = Callable[[str, str, dict, Optional[bytes]], "tuple[int, bytes]"]


class AocError(Exception):
    """An error with the HTTP status and code the handler returns."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def days_in_year(year: int) -> int:
    return 12 if year >= 2025 else 25


def unlock_time(year: int, day: int) -> dt.datetime:
    return dt.datetime(year, 12, day, UNLOCK_UTC_HOUR, tzinfo=dt.timezone.utc)


def check_year(year: int, now: dt.datetime) -> None:
    if not FIRST_YEAR <= year <= now.year:
        raise AocError(400, "invalid", f"No Advent of Code {year}")


def check_day(year: int, day: int, now: dt.datetime) -> None:
    check_year(year, now)
    if not 1 <= day <= days_in_year(year):
        raise AocError(400, "invalid", f"Advent of Code {year} has no day {day}")
    if now < unlock_time(year, day):
        raise AocError(
            403,
            "locked",
            f"{year} day {day} unlocks at {unlock_time(year, day).isoformat()}",
        )


def check_part(part: int) -> None:
    if part not in (1, 2):
        raise AocError(400, "invalid", f"No part {part}")


def check_variant(variant: str | None) -> None:
    if variant is not None and not VARIANT_RE.match(variant):
        raise AocError(400, "invalid", "Variant names are lowercase letters and digits")


def check_example(n: int) -> None:
    if not 1 <= n <= MAX_EXAMPLES:
        raise AocError(400, "invalid", f"Examples are numbered 1 to {MAX_EXAMPLES}")


def example_parts(value) -> list | None:
    """The parts an example is for, sorted, or None unless it's a non-empty list of 1 and 2."""
    if not isinstance(value, list) or not value:
        return None
    if any(type(p) is not int or p not in (1, 2) for p in value):
        return None
    return sorted(set(value))


def input_name(year: int, day: int, example: int | None = None) -> str:
    base = f"{year}-{day:02d}"
    return f"{base}.txt" if example is None else f"{base}-example-{example}.txt"


def solution_name(day: int, part: int, variant: str | None = None) -> str:
    return f"{day:02d}-{part}" + (f"-{variant}" if variant else "") + ".spl"


def normalize_token(token: str) -> str:
    token = token.strip()
    return token.removeprefix("session=")


def read_conf(app_dir: Path) -> dict:
    """aoc.conf merged from default/ and local/, as {stanza: {key: value}}."""
    parser = configparser.ConfigParser(
        interpolation=None, strict=False, delimiters=("=",)
    )
    parser.optionxform = str  # type: ignore[assignment]
    parser.read([app_dir / "default" / "aoc.conf", app_dir / "local" / "aoc.conf"])
    return {s: {k: v.strip() for k, v in parser.items(s)} for s in parser.sections()}


def site_url(conf: dict) -> str:
    """[aoc] base_url (a fake server for development), else adventofcode.com."""
    return (conf.get("aoc", {}).get("base_url") or BASE_URL).rstrip("/")


def data_dir(app_dir: Path, conf: dict | None = None) -> Path:
    """Where inputs, caches and guesses live: app/aoc, or app/aoc/fake when base_url isn't
    adventofcode.com, so a fake server's data never mixes with the real data."""
    conf = read_conf(app_dir) if conf is None else conf
    return app_dir / "aoc" / ("fake" if site_url(conf) != BASE_URL else "")


def parse_user(page: str) -> dict | None:
    """The logged-in user from the page header, or None when the page was served logged out."""
    m = USER_RE.search(page)
    if not m:
        return None
    inner = m.group(1)
    stars = STARS_RE.search(inner)
    name = re.sub(
        r'<span class="star-count">.*?</span>|<a [^>]*supporter[^>]*>.*?</a>',
        "",
        inner,
        flags=re.DOTALL,
    )
    name = html.unescape(re.sub(r"<[^>]+>", "", name)).strip()
    return {"name": name, "stars": int(stars.group(1)) if stars else None}


DAY_STARS_RE = re.compile(r'aria-label="Day (\d+)(?:, (one|two) stars?)?"')


def parse_calendar(page: str) -> dict:
    """Stars per day from a year's calendar page: {day: 1 or 2}, days without stars left out."""
    return {
        int(day): 1 if count == "one" else 2
        for day, count in DAY_STARS_RE.findall(page)
        if count
    }


# The current year's count is padded, like "<span class="star-count"> 2*</span>".
EVENT_STARS_RE = re.compile(r'\[(\d{4})\]</a>\s*<span class="star-count">\s*(\d+)\*</span>')


def parse_events(page: str) -> dict:
    """Stars per year from the events page: {year: stars}, years without stars left out."""
    return {int(year): int(stars) for year, stars in EVENT_STARS_RE.findall(page)}


def parse_puzzle(page: str) -> dict:
    """Puzzle articles (raw HTML, sanitized by the client) and accepted answers, part 1 first."""
    title = TITLE_RE.search(page)
    return {
        "title": html.unescape(title.group(1)) if title else None,
        "parts": ARTICLE_RE.findall(page),
        "answers": [html.unescape(a) for a in ANSWER_RE.findall(page)],
        "user": parse_user(page),
    }


REPLY_RE = re.compile(r"<main>.*?<article[^>]*>(.*?)</article>", re.DOTALL)
RETURN_LINK_RE = re.compile(r"<a [^>]*>\s*\[[^\]<]*\]\s*</a>", re.DOTALL)
# "You can [Share on ...] this victory or [Return to Your Advent Calendar]." holds only links.
SHARE_RE = re.compile(
    r'You can(?: also)?\s+<span class="share">.*?</span>\]</span>[^<.]*'
    r"(?:<a [^>]*>\s*\[[^\]<]*\]\s*</a>)?\s*\.",
    re.DOTALL,
)
NUMBER_WORDS = {
    "a": 1, "an": 1, "one": 1, "two": 2, "three": 3, "four": 4, "five": 5,
    "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10,
}
UNIT_SECONDS = {"s": 1, "m": 60, "h": 3600}
WAIT_RE = re.compile(r"wait (\w+) (second|minute|hour)s?")
LEFT_RE = re.compile(r"you have ((?:\d+\s*[hms]\s*)+) left to wait")


def plain_text(fragment: str) -> str:
    """Text of an HTML fragment on one line, without links like [Return to Day 1] or share links."""
    fragment = RETURN_LINK_RE.sub("", SHARE_RE.sub("", fragment))
    text = re.sub(r"<[^>]+>", "", re.sub(r"</p>", " ", fragment))
    return " ".join(html.unescape(text).split())


def parse_answer_reply(page: str) -> dict:
    """What adventofcode.com said to an answer: {outcome, hint, wait_seconds, message}, the
    outcome being correct, wrong, wait (answered too recently), wrong_level or unknown."""
    m = REPLY_RE.search(page) or re.search(r"<article[^>]*>(.*?)</article>", page, re.DOTALL)
    message = plain_text(m.group(1) if m else page)[:1000]
    text = message.lower().replace("\u2019", "'")
    outcome, hint, wait = "unknown", None, None
    if "that's the right answer" in text:
        outcome = "correct"
    elif "not the right answer" in text:
        outcome = "wrong"
        hint = "high" if "too high" in text else "low" if "too low" in text else None
        w = WAIT_RE.search(text)
        amount = w and (int(w.group(1)) if w.group(1).isdigit() else NUMBER_WORDS.get(w.group(1)))
        wait = amount * UNIT_SECONDS[w.group(2)[0]] if amount else WRONG_WAIT
    elif "answer too recently" in text:
        outcome = "wait"
        left = LEFT_RE.search(text)
        if left:
            wait = sum(
                int(n) * UNIT_SECONDS[unit]
                for n, unit in re.findall(r"(\d+)\s*([hms])", left.group(1))
            )
    elif "right level" in text:
        outcome = "wrong_level"
    return {"outcome": outcome, "hint": hint, "wait_seconds": wait, "message": message}


def as_int(answer: str) -> int | None:
    return int(answer) if re.fullmatch(r"-?\d+", answer) else None


def format_wait(seconds: float) -> str:
    seconds = int(-(-seconds // 1))  # rounded up
    return f"{seconds // 60}:{seconds % 60:02d}"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    # A redirect from adventofcode.com means "log in", so it's reported instead of followed.
    def redirect_request(self, *args, **kwargs):
        return None


def urllib_transport(
    method: str, url: str, headers: dict, data: bytes | None
) -> tuple[int, bytes]:
    opener = urllib.request.build_opener(_NoRedirect)
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with opener.open(request, timeout=20) as response:
            return response.status, response.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read()
    except (urllib.error.URLError, OSError) as e:
        raise AocError(502, "upstream", f"Can't reach adventofcode.com: {e}") from e


@contextlib.contextmanager
def file_lock(path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a+") as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


def write_atomic(path: Path, data: bytes, mode: int = 0o644) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(f".{path.name}.{os.getpid()}.tmp")
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, mode)
    # Set explicitly: splunkd's umask would otherwise make files in the repo owner-only.
    os.fchmod(fd, mode)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    os.replace(tmp, path)


def with_newline(text: str) -> str:
    return text if text.endswith("\n") else text + "\n"


class Workbench:
    def __init__(
        self,
        app_dir: Path,
        token_file: Path,
        transport: Transport = urllib_transport,
        clock: Callable[[], float] = time.time,
        sleep: Callable[[float], None] = time.sleep,
    ):
        self.app_dir = Path(app_dir)
        conf = read_conf(self.app_dir)
        self.base_url = site_url(conf)
        data = data_dir(self.app_dir, conf)
        self.inputs = data / "inputs"
        self.cache = data / "cache"
        # A fake server gets a token of its own, never your adventofcode.com session.
        self.token_file = Path(token_file) if self.base_url == BASE_URL else data / "token"
        self.transport = transport
        self.clock = clock
        self.sleep = sleep
        self.repo_root = conf.get("paths", {}).get("repo_root") or None
        self.contact = conf.get("aoc", {}).get("contact") or ""

    def now(self) -> dt.datetime:
        return dt.datetime.fromtimestamp(self.clock(), tz=dt.timezone.utc)

    # --- Talking to adventofcode.com ---

    def user_agent(self) -> str:
        return f"{REPO_URL} by {self.contact}" if self.contact else REPO_URL

    def _request(
        self, method: str, path: str, token: str | None, data: bytes | None = None
    ) -> tuple[int, bytes]:
        """One request, at least MIN_INTERVAL after the previous one from any handler process."""
        headers = {"User-Agent": self.user_agent()}
        if token:
            headers["Cookie"] = f"session={token}"
        if data is not None:
            headers["Content-Type"] = "application/x-www-form-urlencoded"
        stamp = self.cache / ".last-request"
        with file_lock(self.cache / ".request.lock"):
            try:
                wait = float(stamp.read_text()) + MIN_INTERVAL - self.clock()
            except (OSError, ValueError):
                wait = 0
            if wait > 0:
                self.sleep(min(wait, MIN_INTERVAL))
            try:
                return self.transport(method, self.base_url + path, headers, data)
            finally:
                write_atomic(stamp, str(self.clock()).encode())

    def _cached(
        self,
        path: Path,
        max_age: float | None,
        fetch: Callable[[], bytes],
        force: bool = False,
    ) -> bytes:
        """The cached file if it's fresh enough (max_age None: any age), else fetch() stored there."""

        def fresh() -> bool:
            return path.exists() and (
                max_age is None or self.clock() - path.stat().st_mtime < max_age
            )

        if not force and fresh():
            return path.read_bytes()
        with file_lock(self.cache / f".{path.name}.lock"):
            if (
                not force and fresh()
            ):  # Another process fetched it while this one waited.
                return path.read_bytes()
            body = fetch()
            write_atomic(path, body)
            # The fetch time comes from the same clock the age is checked against.
            os.utime(path, (self.clock(), self.clock()))
            return body

    def _fetched(self, path: Path) -> str:
        return dt.datetime.fromtimestamp(
            path.stat().st_mtime, tz=dt.timezone.utc
        ).isoformat()

    # --- Session token ---

    def read_token(self) -> str | None:
        try:
            token = normalize_token(self.token_file.read_text())
        except OSError:
            return None
        return token or None

    def usable_token(self) -> str | None:
        """The token, unless it's missing or adventofcode.com already rejected it."""
        token = self.read_token()
        return (
            None
            if not token or self._cached_session(token).get("status") == "expired"
            else token
        )

    def require_token(self) -> str:
        token = self.read_token()
        if not token:
            raise AocError(
                401,
                "session_missing",
                f"No Advent of Code session token in {self.token_file}",
            )
        if self._cached_session(token).get("status") == "expired":
            raise AocError(
                401,
                "session_expired",
                "adventofcode.com rejected the session token: update the token",
            )
        return token

    def save_token(self, token: str) -> dict:
        token = normalize_token(token)
        if not TOKEN_RE.match(token):
            raise AocError(
                400,
                "invalid",
                "A session token is the hex value of the adventofcode.com 'session' cookie",
            )
        write_atomic(self.token_file, (token + "\n").encode(), mode=0o600)
        return self.session(refresh=True)

    def delete_token(self) -> dict:
        """Signs out: removes the token file (other tools reading it are signed out too)."""
        self.token_file.unlink(missing_ok=True)
        return self.session()

    def _check(self, status: int, token: str | None) -> None:
        """Raises unless status is 200. adventofcode.com answers an unknown session cookie with a bare
        500 (and the input with 400, or a redirect to log in), so with a token those mean expired."""
        if status == 200:
            return
        if token and (status in (400, 500) or 300 <= status < 400):
            self._store_session(token, {"status": "expired"})
            raise AocError(
                401,
                "session_expired",
                f"adventofcode.com rejected the session token (HTTP {status}): update the token",
            )
        raise AocError(502, "upstream", f"adventofcode.com answered {status}")

    def _store_session(self, token: str, result: dict) -> None:
        record = dict(
            result,
            token=hashlib.sha256(token.encode()).hexdigest(),
            checked=self.clock(),
        )
        write_atomic(self.cache / "session.json", json.dumps(record).encode())

    def _cached_session(self, token: str) -> dict:
        """The last check of this token if it's recent, else {}."""
        try:
            cached = json.loads((self.cache / "session.json").read_text())
        except (OSError, ValueError):
            return {}
        if cached.get("token") != hashlib.sha256(token.encode()).hexdigest():
            return {}
        if self.clock() - cached.get("checked", 0) >= SESSION_MAX_AGE:
            return {}
        return {k: v for k, v in cached.items() if k not in ("token", "checked")}

    def session(self, refresh: bool = False) -> dict:
        token = self.read_token()
        if not token:
            return {"status": "missing", "token_file": str(self.token_file)}
        cached = self._cached_session(token)
        if cached and not refresh:
            return cached
        now = self.now()
        year = now.year if now.month == 12 else now.year - 1
        status, body = self._request("GET", f"/{year}", token)
        try:
            self._check(status, token)
        except AocError as e:
            if e.code == "session_expired":
                return {"status": "expired"}
            raise
        user = parse_user(body.decode("utf-8", "replace"))
        result = {"status": "ok", "user": user} if user else {"status": "expired"}
        self._store_session(token, result)
        return result

    # --- Puzzles and inputs ---

    def puzzle(self, year: int, day: int, refresh: bool = False) -> dict:
        check_day(year, day, self.now())
        path = self.cache / f"puzzle-{year}-{day:02d}.html"
        token = self.usable_token()  # Logged out, the page still has part 1.

        def fetch() -> bytes:
            status, body = self._request("GET", f"/{year}/day/{day}", token)
            self._check(status, token)
            return body

        page = self._cached(path, None, fetch, force=refresh).decode("utf-8", "replace")
        return dict(
            parse_puzzle(page),
            year=year,
            day=day,
            url=f"{self.base_url}/{year}/day/{day}",
            fetched=self._fetched(path),
        )

    def stars(self, year: int, refresh: bool = False) -> dict:
        """Your stars per day of a year, from its calendar page (cached for CALENDAR_MAX_AGE)."""
        check_day(year, 1, self.now())
        token = self.usable_token()
        if not token:
            return {"stars": {}, "logged_in": False}
        path = self.cache / f"calendar-{year}.html"

        def fetch() -> bytes:
            status, body = self._request("GET", f"/{year}", token)
            self._check(status, token)
            return body

        page = self._cached(path, CALENDAR_MAX_AGE, fetch, force=refresh).decode("utf-8", "replace")
        stars = parse_calendar(page)
        return {"stars": {str(day): n for day, n in sorted(stars.items())}, "logged_in": True}

    def events(self, refresh: bool = False) -> dict:
        """Your stars per year, from the events page (cached for CALENDAR_MAX_AGE)."""
        token = self.usable_token()
        if not token:
            return {"stars": {}, "logged_in": False}
        now = self.now()
        year = now.year if now.month == 12 else now.year - 1
        path = self.cache / "events.html"

        def fetch() -> bytes:
            status, body = self._request("GET", f"/{year}/events", token)
            self._check(status, token)
            return body

        page = self._cached(path, CALENDAR_MAX_AGE, fetch, force=refresh).decode("utf-8", "replace")
        stars = parse_events(page)
        return {"stars": {str(y): n for y, n in sorted(stars.items())}, "logged_in": True}

    def input_info(self, year: int, day: int, content: bool = False) -> dict:
        """The input's name and size, and with `content` its text."""
        check_day(year, day, self.now())
        path = self.inputs / input_name(year, day)
        if not path.exists():
            return {"exists": False, "name": path.name}
        text = path.read_text()
        info = {
            "exists": True,
            "name": path.name,
            "bytes": len(text.encode()),
            "lines": len(text.splitlines()),
        }
        if content:
            info["text"] = text
        return info

    def download_input(self, year: int, day: int) -> dict:
        """Downloads the input once; Advent of Code asks tools not to fetch it again."""
        info = self.input_info(year, day)
        if info["exists"]:
            return dict(info, downloaded=False)
        token = self.require_token()
        path = self.inputs / input_name(year, day)
        with file_lock(self.cache / f".{path.name}.lock"):
            if not path.exists():
                status, body = self._request("GET", f"/{year}/day/{day}/input", token)
                self._check(status, token)
                write_atomic(path, body)
        return dict(self.input_info(year, day), downloaded=True)

    # --- Examples ---

    def examples(self, year: int, day: int) -> list:
        check_day(year, day, self.now())
        pattern = re.compile(rf"^{year}-{day:02d}-example-(\d+)\.txt$")
        found = []
        for path in self.inputs.glob(f"{year}-{day:02d}-example-*.txt"):
            m = pattern.match(path.name)
            if m:
                found.append(self._example(year, day, int(m.group(1))))
        return sorted(found, key=lambda e: e["n"])

    def _example(self, year: int, day: int, n: int) -> dict:
        path = self.inputs / input_name(year, day, n)
        try:
            answers = json.loads(path.with_suffix(".json").read_text())
        except (OSError, ValueError):
            answers = {}
        return {
            "n": n,
            "name": path.name,
            "input": path.read_text(),
            "part1": answers.get("part1"),
            "part2": answers.get("part2"),
            "parts": example_parts(answers.get("parts")) or [1, 2],
        }

    def save_example(self, year: int, day: int, n: int | None, body: dict) -> dict:
        """Creates an example (n None: the next free number) or replaces example n."""
        check_day(year, day, self.now())
        text = body.get("input")
        if not isinstance(text, str) or not text.strip():
            raise AocError(400, "invalid", "An example needs an input")
        answers = {}
        for key in ("part1", "part2"):
            value = body.get(key)
            if value is not None and not isinstance(value, (str, int)):
                raise AocError(400, "invalid", f"{key} must be a string")
            value = str(value).strip() if value is not None else ""
            answers[key] = value or None
        parts = None
        if body.get("parts") is not None:
            parts = example_parts(body["parts"])
            if parts is None:
                raise AocError(400, "invalid", "parts must list part 1, part 2 or both")
        with file_lock(self.cache / f".{year}-{day:02d}-examples.lock"):
            if n is None:
                n = max((e["n"] for e in self.examples(year, day)), default=0) + 1
            check_example(n)
            path = self.inputs / input_name(year, day, n)
            if parts is None:
                # Not given: keep what a replaced example had, else both parts.
                parts = self._example(year, day, n)["parts"] if path.exists() else [1, 2]
            answers["parts"] = parts
            write_atomic(path, with_newline(text).encode())
            write_atomic(
                path.with_suffix(".json"),
                (json.dumps(answers, indent=2) + "\n").encode(),
            )
        return self._example(year, day, n)

    def delete_example(self, year: int, day: int, n: int) -> None:
        check_day(year, day, self.now())
        check_example(n)
        path = self.inputs / input_name(year, day, n)
        if not path.exists():
            raise AocError(404, "not_found", f"No example {n} for {year} day {day}")
        path.unlink()
        path.with_suffix(".json").unlink(missing_ok=True)

    # --- Answers ---

    def _guesses_path(self, year: int, day: int) -> Path:
        return self.inputs / f"{year}-{day:02d}-guesses.json"

    def _guesses(self, year: int, day: int) -> list:
        try:
            guesses = json.loads(self._guesses_path(year, day).read_text())
        except (OSError, ValueError):
            return []
        return guesses if isinstance(guesses, list) else []

    def answers(self, year: int, day: int) -> dict:
        """The day's guesses log, the bounds per part from "too high/low" replies, and the end of
        the wait for the next answer when one is still running."""
        check_day(year, day, self.now())
        return self._summary(self._guesses(year, day))

    def _summary(self, guesses: list) -> dict:
        parts = {}
        for part in (1, 2):
            low = high = None
            for g in guesses:
                n = as_int(g["answer"])
                if g["part"] != part or n is None:
                    continue
                if g.get("hint") == "low" and (low is None or n > as_int(low)):
                    low = g["answer"]
                if g.get("hint") == "high" and (high is None or n < as_int(high)):
                    high = g["answer"]
            parts[str(part)] = {"low": low, "high": high}
        now = self.now().isoformat(timespec="seconds")
        waits = [g["wait_until"] for g in guesses if (g.get("wait_until") or "") > now]
        return {"guesses": guesses, "parts": parts, "wait_until": max(waits, default=None)}

    def submit(self, year: int, day: int, part: int, answer: object) -> dict:
        """Sends an answer to adventofcode.com, unless it can't be right or would only be
        refused, and logs the reply. Returns the reply and the updated answers()."""
        check_day(year, day, self.now())
        check_part(part)
        answer = str(answer).strip() if isinstance(answer, (str, int)) else ""
        if not answer or len(answer) > MAX_ANSWER:
            raise AocError(400, "invalid", f"An answer is 1 to {MAX_ANSWER} characters")
        token = self.require_token()
        with file_lock(self.cache / f".{year}-{day:02d}-guesses.lock"):
            accepted = self.puzzle(year, day)["answers"]
            if len(accepted) >= part:
                raise AocError(409, "solved", f"Part {part} is solved already: {accepted[part - 1]}")
            if part == 2 and not accepted:
                raise AocError(409, "part1_unsolved", "Solve part 1 first")
            if part == 2 and answer == accepted[0]:
                raise AocError(409, "same_as_part1", f"{answer} is part 1's answer")
            guesses = self._guesses(year, day)
            self._check_guess(self._summary(guesses), guesses, part, answer)
            body = urllib.parse.urlencode({"level": part, "answer": answer}).encode()
            status, page = self._request("POST", f"/{year}/day/{day}/answer", token, body)
            self._check(status, token)
            page = page.decode("utf-8", "replace")
            if "[Log In]" in page:  # served logged out: the token no longer works
                self._check(500, token)
            reply = parse_answer_reply(page)
            now = self.now()
            wait = reply["wait_seconds"]
            until = now + dt.timedelta(seconds=wait) if wait else None
            guesses.append(
                {
                    "part": part,
                    "answer": answer,
                    "time": now.isoformat(timespec="seconds"),
                    "outcome": reply["outcome"],
                    "hint": reply["hint"],
                    "wait_until": until and until.isoformat(timespec="seconds"),
                    "message": reply["message"],
                }
            )
            write_atomic(
                self._guesses_path(year, day), (json.dumps(guesses, indent=2) + "\n").encode()
            )
        if reply["outcome"] in ("correct", "wrong_level"):
            # The cached pages are out of date: the next requests fetch the new answers and stars.
            for name in (f"puzzle-{year}-{day:02d}.html", f"calendar-{year}.html", "events.html"):
                (self.cache / name).unlink(missing_ok=True)
        return dict(reply, part=part, answer=answer, answers=self._summary(guesses))

    def _check_guess(self, summary: dict, guesses: list, part: int, answer: str) -> None:
        if any(
            g["part"] == part and g["answer"] == answer and g["outcome"] == "wrong"
            for g in guesses
        ):
            raise AocError(409, "guessed", f"{answer} was already guessed, and it's wrong")
        bounds = summary["parts"][str(part)]
        n = as_int(answer)
        if n is None and (bounds["low"] is not None or bounds["high"] is not None):
            raise AocError(409, "out_of_bounds", "The answer is a number: there were too high/low replies")
        if n is not None and bounds["low"] is not None and n <= as_int(bounds["low"]):
            raise AocError(409, "out_of_bounds", f"{bounds['low']} is too low already, so {answer} is too")
        if n is not None and bounds["high"] is not None and n >= as_int(bounds["high"]):
            raise AocError(409, "out_of_bounds", f"{bounds['high']} is too high already, so {answer} is too")
        if summary["wait_until"]:
            left = dt.datetime.fromisoformat(summary["wait_until"]) - self.now()
            raise AocError(
                409,
                "wait",
                f"Wait {format_wait(left.total_seconds())} before answering again",
            )

    # --- Solutions ---

    def solutions_dir(self) -> Path:
        if not self.repo_root:
            raise AocError(
                500,
                "not_configured",
                "No [paths] repo_root in aoc.conf: run .devcontainer/configure_app.sh",
            )
        return Path(self.repo_root) / "solutions"

    def solutions(self, year: int) -> list:
        check_year(year, self.now())
        found = []
        for path in (self.solutions_dir() / str(year)).glob("*.spl"):
            m = SOLUTION_RE.match(path.name)
            if m:
                found.append(
                    {
                        "day": int(m.group(1)),
                        "part": int(m.group(2)),
                        "variant": m.group(3),
                        "name": path.name,
                    }
                )
        return sorted(found, key=lambda s: (s["day"], s["part"], s["variant"] or ""))

    def _solution_path(
        self, year: int, day: int, part: int, variant: str | None
    ) -> Path:
        check_day(year, day, self.now())
        check_part(part)
        check_variant(variant)
        return self.solutions_dir() / str(year) / solution_name(day, part, variant)

    def read_solution(
        self, year: int, day: int, part: int, variant: str | None = None
    ) -> dict:
        path = self._solution_path(year, day, part, variant)
        if not path.exists():
            raise AocError(404, "not_found", f"No solution {year}/{path.name}")
        return {"name": f"{year}/{path.name}", "spl": path.read_text()}

    def write_solution(
        self, year: int, day: int, part: int, variant: str | None, spl: object
    ) -> dict:
        if not isinstance(spl, str) or not spl.strip():
            raise AocError(400, "invalid", "A solution needs SPL")
        path = self._solution_path(year, day, part, variant)
        write_atomic(path, with_newline(spl).encode())
        return {"name": f"{year}/{path.name}"}

    def _variant_path(self, year: int, day: int, part: int, variant: str) -> Path:
        """A variant's file; the main solution can't be deleted or renamed."""
        if not variant:
            raise AocError(400, "invalid", "Only variants can be deleted or renamed")
        return self._solution_path(year, day, part, variant)

    def delete_solution(self, year: int, day: int, part: int, variant: str) -> dict:
        path = self._variant_path(year, day, part, variant)
        if not path.exists():
            raise AocError(404, "not_found", f"No solution {year}/{path.name}")
        path.unlink()
        return {"name": f"{year}/{path.name}"}

    def rename_solution(
        self, year: int, day: int, part: int, variant: str, to: object
    ) -> dict:
        path = self._variant_path(year, day, part, variant)
        if not isinstance(to, str):
            raise AocError(400, "invalid", "A rename needs the new variant name")
        target = self._variant_path(year, day, part, to)
        if not path.exists():
            raise AocError(404, "not_found", f"No solution {year}/{path.name}")
        if target.exists():
            raise AocError(409, "exists", f"{year}/{target.name} already exists")
        path.rename(target)
        return {"name": f"{year}/{target.name}"}

    def render(self) -> None:
        """Re-renders savedsearches.conf and the nav with the repo's venv (Splunk's Python has no jinja2)."""
        root = Path(self.repo_root or "")
        env = {
            k: v for k, v in os.environ.items() if k not in ("PYTHONPATH", "PYTHONHOME")
        }
        try:
            subprocess.run(
                [
                    str(root / ".venv" / "bin" / "python"),
                    "app/bin/render_app.py",
                    "--no-reload",
                ],
                cwd=root,
                env=env,
                capture_output=True,
                text=True,
                timeout=60,
                check=True,
            )
        except subprocess.CalledProcessError as e:
            raise AocError(
                500, "render_failed", (e.stderr or e.stdout or str(e)).strip()
            ) from e
        except (OSError, subprocess.SubprocessError) as e:
            raise AocError(500, "render_failed", str(e)) from e

    # --- Leaderboards ---

    def leaderboard(self, year: int, board: str) -> dict:
        check_year(year, self.now())
        if not BOARD_RE.match(board):
            raise AocError(400, "invalid", "A leaderboard ID is a number")
        token = self.require_token()
        path = self.cache / f"leaderboard-{year}-{board}.json"

        def fetch() -> bytes:
            status, body = self._request(
                "GET", f"/{year}/leaderboard/private/view/{board}.json", token
            )
            if 300 <= status < 400:
                raise AocError(
                    403,
                    "leaderboard_unavailable",
                    "Session expired, or no access to this leaderboard",
                )
            self._check(status, token)
            json.loads(body)  # Don't cache a page that isn't JSON.
            return body

        data = json.loads(self._cached(path, LEADERBOARD_MAX_AGE, fetch))
        return {
            "fetched": self._fetched(path),
            "max_age": LEADERBOARD_MAX_AGE,
            "leaderboard": data,
        }
