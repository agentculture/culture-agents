"""One D4 world: a real core (stub harness), a checkout cloned from a bare remote, and
culture-rules' node code driven beside them (``rules.py``)."""

from __future__ import annotations

import importlib.util
import shutil
import subprocess  # nosec B404 - the tests run git on their own temporary repositories
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

from tests.acceptance.d1.support import AGENT, REPO_ROOT, Core, wait_for
from tests.acceptance.d4.rules import CALLER, Rules

STATE, STATUS, OUTPUTS = "state", "status", "outputs"
AGENT_RUN_ID = "agent_run_id"
RUN_ID, RECORDS, HISTORY = "run_id", "records", "history"
BRANCH, COMMITS = "branch", "commits"
WORK = "work"
RUNS_PREFIX = "runs/"
REFERENCE_CLIENT = REPO_ROOT / "reference" / "python-client" / "control_client.py"
DIRECT_CALLER = {"kind": "operator", "id": "thor-operator"}
RULES_CALLER = {"kind": "agent", "id": CALLER}
#: How long a stub run of ``LONG_FILES`` files stays active (150 ms per file by default).
LONG_FILES = ", ".join(f"f{i:02d}.txt" for i in range(60))


def git(repo: Path, *args: str) -> str:
    done = subprocess.run(  # nosec B603 B607
        ["git", "-c", "user.name=t", "-c", "user.email=t@t.invalid", *args],
        cwd=repo,
        capture_output=True,
        text=True,
        check=True,
    )
    return done.stdout.strip()


class World:
    """The core, the remote and its checkout, and the culture-rules driver (not set up yet)."""

    def __init__(self, core: Core, checkout_root: Path) -> None:
        self.core = core
        allowed = core.add_repo()  # allowed in the core's allow-list for the stub harness
        self.remote = core.root / "remote.git"
        git(core.root, "clone", "-q", "--bare", str(allowed), str(self.remote))
        shutil.rmtree(allowed)
        git(core.root, "clone", "-q", str(self.remote), str(allowed))
        self.checkout = allowed
        #: The step's ``repo``: the clone URL the checkout was cloned from (a local path).
        self.url = str(self.remote)
        self.rules = Rules(checkout_root, core.root)

    def setup_rules(self, socket_path: Path | None = None) -> dict[str, Any]:
        """Store the actor with the core's socket (or a proxy's) and build the first node."""
        return self.rules.setup(
            socket_path or self.core.socket, AGENT, {self.url: str(self.checkout)}
        )

    def close(self) -> None:
        self.rules.close()

    # -- git -----------------------------------------------------------------------------

    def head(self) -> str:
        return git(self.checkout, "rev-parse", "HEAD")

    def commit_on_main(self, name: str) -> str:
        (self.checkout / name).write_text(f"{name}\n")
        git(self.checkout, "add", name)
        git(self.checkout, "commit", "-q", "-m", f"add {name}")
        return self.head()

    def remote_refs(self) -> str:
        return git(self.remote, "for-each-ref", "--format=%(refname) %(objectname)")

    def run_branches(self) -> list[str]:
        out = git(self.checkout, "for-each-ref", "--format=%(refname:short)", "refs/heads/runs/")
        return [b for b in out.splitlines() if b]

    def branch_commits(self, branch: str, base: str) -> list[str]:
        return git(self.checkout, "rev-list", "--reverse", f"{base}..{branch}").splitlines()

    def parent_of(self, commit: str) -> str:
        return git(self.checkout, "rev-parse", f"{commit}^")

    def is_ancestor(self, older: str, newer: str) -> bool:
        done = subprocess.run(  # nosec B603 B607
            ["git", "merge-base", "--is-ancestor", older, newer], cwd=self.checkout, check=False
        )
        return done.returncode == 0

    # -- workflow runs -------------------------------------------------------------------

    def begin(self, instruction: str, head_sha: str | None = None) -> dict[str, Any]:
        """Start a workflow run whose agent step runs ``instruction`` on ``head_sha``."""
        inputs = {"instruction": instruction, "repo": self.url, "head_sha": head_sha or self.head()}
        return self.rules.call("begin", inputs=inputs)

    def wait_record(self, run_id: str, seconds: float = 20) -> str:
        """Cycle until the agent step's record names its run; the run id."""
        shown = self.rules.call("wait_record", run_id=run_id, seconds=seconds, timeout=seconds + 30)
        (rec,) = shown["records"]
        assert rec[AGENT_RUN_ID], f"no run id on the record: {rec}"
        return rec[AGENT_RUN_ID]

    def wait_workflow(self, run_id: str, seconds: float = 60) -> dict[str, Any]:
        return self.rules.call("wait", run_id=run_id, seconds=seconds, timeout=seconds + 30)

    def show(self, run_id: str) -> dict[str, Any]:
        return self.rules.call("show", run_id=run_id)

    def dump(self) -> str:
        return self.rules.call("dump")["text"]

    # -- the core ------------------------------------------------------------------------

    def core_runs(self) -> list[dict[str, Any]]:
        return self.core.ok("runs", "list", "--limit", "500")["runs"]

    def runs_for(self, workflow_run: str) -> list[dict[str, Any]]:
        """The core's runs whose caller reference names ``workflow_run``."""
        found = []
        for run in self.core_runs():
            shown = self.core.show(run["id"])
            ref = shown.get("caller_ref") or {}
            if (ref.get("values") or {}).get("workflow_run") == workflow_run:
                found.append(shown)
        return found

    def wait_core_state(self, run_id: str, states: set[str], seconds: float = 30) -> dict:
        return self.core.wait_run(run_id, lambda r: r[STATE] in states, "/".join(states), seconds)

    def wait_running(self, run_id: str) -> dict[str, Any]:
        return self.wait_core_state(run_id, {"running"}, 20)

    def secrets_seen(self, tokens: list[str]) -> list[str]:
        """Where any of ``tokens`` appears: the store, the driver's log, the core's log."""
        places = {
            "store": self.dump(),
            "driver log": self.rules.log_text(),
            "core log": self.core.stderr(),
        }
        return [name for name, text in places.items() for t in tokens if t in text]

    def branches_listed(self) -> list[str]:
        listed = self.core.ok("branches", "list", "--repo", str(self.checkout))
        return sorted(entry["branch"] for entry in _entries(listed))

    def direct_client(self) -> Any:
        """The reference client as a caller that is not culture-rules, on the core's socket."""
        return reference_client().ControlClient(DIRECT_CALLER, path=str(self.core.socket))

    def cycle_until(self, what: str, probe: Any, seconds: float = 20) -> Any:
        """Run node cycles until ``probe()`` is truthy."""

        def step() -> Any:
            self.rules.call("cycle")
            return probe()

        return wait_for(what, step, seconds, every=0.2)


def _entries(listed: dict[str, Any]) -> list[dict[str, Any]]:
    return listed["branches"]


_LOADED: dict[str, ModuleType] = {}


def reference_client() -> ModuleType:
    """``reference/python-client/control_client.py``, loaded from its file (a file to cite)."""
    if "cc" not in _LOADED:
        spec = importlib.util.spec_from_file_location("d4_control_client", REFERENCE_CLIENT)
        assert spec is not None
        assert spec.loader is not None
        module = importlib.util.module_from_spec(spec)
        sys.modules[spec.name] = module  # dataclasses look the module up by name
        spec.loader.exec_module(module)
        _LOADED["cc"] = module
    return _LOADED["cc"]


def delivered(history: list[dict[str, Any]]) -> int:
    """How many times the agent step's result was delivered (its advance past waiting)."""
    return sum(1 for h in history if h["event"].startswith("delivered"))


def events_of(history: list[dict[str, Any]]) -> list[str]:
    return [h["event"] for h in history]
