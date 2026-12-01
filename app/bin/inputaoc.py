#!/usr/bin/env python
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "lib"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from aoc_lib import data_dir
from splunklib.searchcommands import Configuration, GeneratingCommand, Option, dispatch, validators

# app/aoc/inputs, or the fake server's inputs when aoc.conf points to one.
INPUTS = data_dir(Path(os.path.dirname(os.path.abspath(__file__))).parent) / "inputs"


@Configuration(type="reporting", streaming=False)
class InputAOC(GeneratingCommand):
    strip_whitespace = Option(
        doc="""'
        **Syntax:** **preserve_newline=***<integer>*
        **Description:** Remove leading and trailing whitespace, default: True """,
        validate=validators.Boolean(),
        default=True,
    )

    def generate(self):
        if not self.fieldnames:
            raise ValueError("No filename provided")
        if not re.search(r"^[\w,\s-]+(\.[\w,\s-]+)?$", self.fieldnames[0]):
            raise ValueError("Invalid filename provided")
        path = INPUTS / f"{self.fieldnames[0]}"
        if not path.exists() or not path.is_file():
            raise ValueError("File does not exist")
        with open(path) as f:
            for line in f:
                if self.strip_whitespace:
                    line = line.strip()
                yield {"_raw": line}


dispatch(InputAOC, sys.argv, sys.stdin, sys.stdout, __name__)
