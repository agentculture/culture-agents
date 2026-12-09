"""Explain entry for ``agents runs result`` (split from ``catalog_control`` for the line cap)."""

from __future__ import annotations

from culture_agents.explain.catalog_control import CORE_NOTE

_RESULT = f"""\
# agents runs result <run_id>

Shows the outcome of a terminal run: state, branch, commits, summary, error. On
a run that is still active the core answers `conflict` (retryable); a run in
state `unknown` is never reported as succeeded.

`summary` is the text the run produced, joined. Since API 4.2 the result also
carries `final_message`, the agent's final message, as its own field: text mode
prints it as `final message:` (control characters shown as escapes, since it is
the run's own text) and `--json` carries `final_message`. A run that ended with
no final message has none: no line in text mode and no field in `--json`, never
an empty one and never the summary in its place. Both are data, not commands.

On a run on another fleet member (API 3.3) the result is read from that member,
and its branch `runs/<run_id>` is brought into the checkout the CLI runs in (or
`--into <checkout>`) from a git bundle that this core reads from the member over
the fleet transport: no shell on that host. The bundle holds only that run's
ref and the commits after its base commit, so the checkout must hold the base.
Outside a checkout, or with `--no-fetch`, nothing is fetched; `--json` carries
`fetched` (null, or the branch, checkout and tip).

## Usage

    agents runs result <run_id> --json
    agents runs result <run_id> --into ../culture-agents

{CORE_NOTE}"""

RESULT_ENTRIES: dict[tuple[str, ...], str] = {("runs", "result"): _RESULT}
