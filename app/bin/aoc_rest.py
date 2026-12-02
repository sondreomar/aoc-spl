"""Persistent REST handler for /services/aoc/*, exposed to Splunk Web as /splunkd/__raw/services/aoc/*.

A thin wrapper: routing and Splunk specifics live here, everything else in aoc_lib.
"""

import json
import logging
import os
import re
import sys
from logging.handlers import RotatingFileHandler
from pathlib import Path

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import aoc_lib
import splunk.rest
from aoc_lib import AocError
from splunk.persistconn.application import PersistentServerConnectionApplication

APP = "advent-of-code"
# Not resolved: through the bind mount, the app directory is what Splunk sees.
APP_DIR = Path(os.path.dirname(os.path.abspath(__file__))).parent
TOKEN_FILE = Path(
    os.environ.get("AOC_TOKEN_FILE", os.path.expanduser("~/.config/aocd/token"))
)
RELOAD = ("saved/searches", "data/ui/nav")


def _logger():
    logger = logging.getLogger("aoc_rest")
    if not logger.handlers:
        log_dir = (
            Path(os.environ.get("SPLUNK_HOME", "/opt/splunk"))
            / "var"
            / "log"
            / "splunk"
        )
        handler = RotatingFileHandler(
            log_dir / "aoc_rest.log", maxBytes=1_000_000, backupCount=2
        )
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(message)s"))
        logger.addHandler(handler)
        logger.setLevel(logging.INFO)
    return logger


log = _logger()

YEAR = r"(?P<year>\d{4})"
DAY = r"(?P<day>\d{1,2})"
PART = r"(?P<part>\d)"
ROUTES = []


def route(method, pattern):
    def register(fn):
        ROUTES.append((method, re.compile(f"^{pattern}$"), fn))
        return fn

    return register


def _ints(params):
    return {
        k: (int(v) if k in ("year", "day", "part", "n") and v is not None else v)
        for k, v in params.items()
    }


class AocHandler(PersistentServerConnectionApplication):
    def __init__(self, _command_line=None, _command_arg=None):
        super().__init__()

    def handle(self, in_string):
        request = json.loads(in_string)
        method = request.get("method", "GET").upper()
        path = request.get("path_info", "").strip("/")
        try:
            for route_method, pattern, fn in ROUTES:
                m = pattern.match(path)
                if m and route_method == method:
                    return self._reply(
                        200, fn(_Request(request), **_ints(m.groupdict()))
                    )
            if any(pattern.match(path) for _, pattern, _ in ROUTES):
                raise AocError(
                    405, "method_not_allowed", f"{method} isn't supported on aoc/{path}"
                )
            raise AocError(404, "not_found", f"No endpoint aoc/{path}")
        except AocError as e:
            if e.status >= 500:
                log.warning("%s aoc/%s: %s %s", method, path, e.code, e.message)
            return self._reply(e.status, {"error": e.code, "message": e.message})
        except Exception as e:
            log.exception("%s aoc/%s failed", method, path)
            return self._reply(500, {"error": "internal", "message": str(e)})

    @staticmethod
    def _reply(status, body):
        return {
            "status": status,
            "payload": json.dumps(body),
            "headers": {"Content-Type": "application/json"},
        }


class _Request:
    def __init__(self, raw):
        self.raw = raw
        self.query = dict(raw.get("query") or [])
        self.session_key = (raw.get("session") or {}).get("authtoken")
        self.workbench = aoc_lib.Workbench(APP_DIR, TOKEN_FILE)

    def flag(self, name):
        return self.query.get(name, "").lower() in ("1", "true", "yes")

    def body(self):
        payload = self.raw.get("payload") or ""
        try:
            body = json.loads(payload) if payload else {}
        except ValueError as e:
            raise AocError(400, "invalid", "The request body must be JSON") from e
        if not isinstance(body, dict):
            raise AocError(400, "invalid", "The request body must be a JSON object")
        return body

    def reload(self):
        """Reloads saved searches and the nav, not the whole app, which could restart this handler."""
        for endpoint in RELOAD:
            response, _ = splunk.rest.simpleRequest(
                f"/servicesNS/nobody/{APP}/{endpoint}/_reload",
                sessionKey=self.session_key,
                method="POST",
            )
            if response.status >= 300:
                raise AocError(
                    500,
                    "reload_failed",
                    f"Reloading {endpoint} answered {response.status}",
                )


@route("GET", "session")
def get_session(req):
    return req.workbench.session(refresh=req.flag("refresh"))


@route("PUT", "session")
def put_session(req):
    return req.workbench.save_token(str(req.body().get("token", "")))


@route("DELETE", "session")
def delete_session(req):
    return req.workbench.delete_token()


@route("GET", f"puzzle/{YEAR}/{DAY}")
def get_puzzle(req, year, day):
    return req.workbench.puzzle(year, day, refresh=req.flag("refresh"))


@route("GET", "events")
def get_events(req):
    return req.workbench.events(refresh=req.flag("refresh"))


@route("GET", f"stars/{YEAR}")
def get_stars(req, year):
    return req.workbench.stars(year, refresh=req.flag("refresh"))


@route("GET", f"input/{YEAR}/{DAY}")
def get_input(req, year, day):
    return req.workbench.input_info(year, day, content=req.flag("content"))


@route("POST", f"input/{YEAR}/{DAY}")
def post_input(req, year, day):
    return req.workbench.download_input(year, day)


@route("GET", f"answers/{YEAR}/{DAY}")
def get_answers(req, year, day):
    return req.workbench.answers(year, day)


@route("POST", f"answer/{YEAR}/{DAY}/{PART}")
def post_answer(req, year, day, part):
    return req.workbench.submit(year, day, part, req.body().get("answer"))


@route("GET", f"examples/{YEAR}/{DAY}")
def get_examples(req, year, day):
    return {"examples": req.workbench.examples(year, day)}


@route("POST", f"examples/{YEAR}/{DAY}")
def post_example(req, year, day):
    return req.workbench.save_example(year, day, None, req.body())


@route("PUT", f"examples/{YEAR}/{DAY}/(?P<n>\\d{{1,2}})")
def put_example(req, year, day, n):
    return req.workbench.save_example(year, day, n, req.body())


@route("DELETE", f"examples/{YEAR}/{DAY}/(?P<n>\\d{{1,2}})")
def delete_example(req, year, day, n):
    req.workbench.delete_example(year, day, n)
    return {"deleted": n}


@route("GET", f"solutions/{YEAR}")
def get_solutions(req, year):
    return {"solutions": req.workbench.solutions(year)}


SOLUTION = f"solution/{YEAR}/{DAY}/{PART}(?:/(?P<variant>[^/]+))?"


@route("GET", SOLUTION)
def get_solution(req, year, day, part, variant=None):
    return req.workbench.read_solution(year, day, part, variant)


@route("PUT", SOLUTION)
def put_solution(req, year, day, part, variant=None):
    result = req.workbench.write_solution(
        year, day, part, variant, req.body().get("spl")
    )
    req.workbench.render()
    req.reload()
    return dict(result, saved=True)


VARIANT_SOLUTION = f"solution/{YEAR}/{DAY}/{PART}/(?P<variant>[^/]+)"


@route("DELETE", VARIANT_SOLUTION)
def delete_solution(req, year, day, part, variant):
    result = req.workbench.delete_solution(year, day, part, variant)
    req.workbench.render()
    req.reload()
    return dict(result, deleted=True)


@route("POST", f"{VARIANT_SOLUTION}/rename")
def rename_solution(req, year, day, part, variant):
    result = req.workbench.rename_solution(
        year, day, part, variant, req.body().get("to")
    )
    req.workbench.render()
    req.reload()
    return dict(result, renamed=True)


@route("GET", f"leaderboard/{YEAR}/(?P<board>[^/]+)")
def get_leaderboard(req, year, board):
    return req.workbench.leaderboard(year, board)
