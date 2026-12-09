"""Drives culture-rules' real node code for the D4 acceptance suite, in its own interpreter.

Run by ``tests/acceptance/d4/rules.py`` as ``<culture-rules python> -P rules_driver.py`` with
``PYTHONPATH`` set to the culture-rules checkout, so it imports culture-rules only and nothing of
culture-agents (``-P`` keeps this file's directory off ``sys.path``). It reads one JSON request
per line on stdin and writes one JSON answer per line on the original stdout; anything else
printed, and every log line, goes to stderr (a log file the tests read).

What it puts together is what ``culture_rules.node.runner.run_node`` does in production, with an
in-memory store: a ``MemoryStore``, the enrolled machine, a stored ``agent`` actor document with
the run-agent params and a machine pin, a ``Node`` whose router builds adapters through
``default_factories`` (the real factory), and real ``run_once`` cycles that drive the wait and
cancel hooks. The only injected port is the source step's, which hands the agent step its input.
Standard library and culture-rules only.
"""

from __future__ import annotations

import json
import logging
import os
import sys
import time
import traceback
from collections.abc import Mapping
from datetime import datetime
from typing import Any

import culture_rules
from culture_rules.actors import run_records as rr
from culture_rules.engine.actorport import InvocationContext, InvocationResult
from culture_rules.engine.runs import RUNS_COLLECTION, Containment, step_state
from culture_rules.machines.enrol import enrol
from culture_rules.machines.probe import ProbeResult
from culture_rules.model.action import Action
from culture_rules.model.actor import Actor
from culture_rules.model.machine import Machine
from culture_rules.model.placement import Placement
from culture_rules.model.rule import Rule, Trigger, WorkflowRef
from culture_rules.model.workflow import Edge, Port, Step, Workflow
from culture_rules.node.actors import ACTORS_COLLECTION, default_factories
from culture_rules.node.daemon import HeartbeatOptions, Node, NodeOptions
from culture_rules.server.run_view import with_agent_runs
from culture_rules.store.memory import MemoryStore

WORK, SRC, WF = "work", "src", "wf"
RULE_ID = "d4-acceptance"
RUN_ID, STATUS = "run_id", "status"
ADDRESS = ("instruction", "repo", "head_sha")
OUTPUTS = ("run_id", "state", "final_message", "branch", "commits")
BEATS = HeartbeatOptions(
    probe=lambda: ProbeResult(tools={}), load_reader=dict, engine_version=RULE_ID
)
OPERATOR = "thor-ops"


class SourcePort:
    """The source step: answers each workflow run's agent-step input, registered by ``begin``."""

    supports_idempotency_key = True

    def __init__(self) -> None:
        self.inputs: dict[str, dict[str, Any]] = {}

    def invoke(
        self,
        input: Mapping[str, Any],
        idempotency_key: str,
        deadline: datetime,
        *,
        context: InvocationContext,
    ) -> InvocationResult:
        del input, idempotency_key, deadline
        return InvocationResult.completed(dict(self.inputs.get(context.run_id, {})))


def _workflow(actor_id: str, timeout_s: float) -> Workflow:
    addr = tuple(Port(name=n, type="string", required=True) for n in ADDRESS)
    outs = tuple(Port(name=n, type="any", required=False) for n in OUTPUTS)
    work = Step(
        id=WORK,
        kind="actor_task",
        inputs=addr,
        outputs=outs,
        timeout_s=timeout_s,
        placement=Placement(actor=actor_id),
    )
    src = Step(id=SRC, kind="code", outputs=addr)
    edges = tuple(Edge(source=SRC, source_port=n, target=WORK, target_port=n) for n in ADDRESS)
    return Workflow(id=WF, name=WF, version=1, inputs=(), steps=(src, work), edges=edges)


def _rule() -> Rule:
    return Rule(
        id=RULE_ID,
        name=RULE_ID,
        trigger=Trigger(kind="manual"),
        workflow=WorkflowRef(id=WF, version=None, inputs={}),
        action=Action(kind="noop"),
    )


class Session:
    """One store shared by the nodes built over it; ``restart`` drops the node object."""

    def __init__(self) -> None:
        self.store: MemoryStore | None = None
        self.node: Node | None = None
        self.source = SourcePort()
        self.host = ""
        self.actor_id = ""
        self.nodes_built = 0

    # -- setup -------------------------------------------------------------------------

    def op_setup(self, host: str, actor_id: str, params: dict[str, Any]) -> dict[str, Any]:
        self.host, self.actor_id = host, actor_id
        self.store = MemoryStore()
        enrol(self.store, Machine(name=host, roles=("engine_node",)), apply=True)
        doc = Actor(id=actor_id, name=actor_id, kind="agent", machine=host, params=params)
        self.store.put(ACTORS_COLLECTION, doc.to_dict())
        self.node = self._new_node()
        return {"culture_rules": culture_rules.__file__, "python": sys.version.split()[0]}

    def _new_node(self) -> Node:
        node = Node(
            self.store,
            self.host,
            actors={"*": self.source},
            adapters=default_factories(self.store),
            heartbeat_options=BEATS,
            options=NodeOptions(listen_gateways=False),
        )
        node.start()
        self.nodes_built += 1
        return node

    def op_stop_node(self) -> dict[str, Any]:
        """Stop the node object and drop it; the store stays (as a node process that ended)."""
        old, self.node = self.node, None
        old.stop()
        old.close()
        return {"nodes_built": self.nodes_built}

    def op_new_node(self) -> dict[str, Any]:
        """Build a new node over the same store."""
        self.node = self._new_node()
        return {"nodes_built": self.nodes_built}

    # -- workflow runs -----------------------------------------------------------------

    def op_begin(self, inputs: dict[str, str], timeout_s: float = 3600) -> dict[str, Any]:
        """Start a workflow run (source step -> agent step) and run one node cycle."""
        run = self.node.executor.start(_rule(), _workflow(self.actor_id, timeout_s))
        self.source.inputs[run["id"]] = dict(inputs)
        return {RUN_ID: run["id"], "cycle": self.op_cycle()}

    def op_cycle(self, count: int = 1) -> dict[str, Any]:
        errors: list[str] = []
        for _ in range(count):
            errors.extend(self.node.run_once().errors)
        return {"errors": errors}

    def op_wait(self, run_id: str, seconds: float, every: float = 0.3) -> dict[str, Any]:
        """Cycle until the workflow run is no longer running, or ``seconds`` pass."""
        deadline = time.monotonic() + seconds
        errors: list[str] = []
        cycles = 0
        while True:
            errors.extend(self.node.run_once().errors)
            cycles += 1
            run = self.store.get(RUNS_COLLECTION, run_id)
            if run[STATUS] != "running" or time.monotonic() >= deadline:
                break
            time.sleep(every)
        return {"cycles": cycles, "errors": errors, **self.op_show(run_id)}

    def op_wait_record(self, run_id: str, seconds: float, every: float = 0.3) -> dict[str, Any]:
        """Cycle until the agent step's record carries a run id, or ``seconds`` pass."""
        deadline = time.monotonic() + seconds
        cycles = 0
        while not self._records(run_id) or not self._records(run_id)[-1].get("agent_run_id"):
            if time.monotonic() >= deadline:
                break
            time.sleep(every)
            self.node.run_once()
            cycles += 1
        return {"cycles": cycles, **self.op_show(run_id)}

    def op_cancel_workflow(self, run_id: str) -> dict[str, Any]:
        Containment(self.store).cancel(run_id, OPERATOR, "d4 acceptance")
        return self.op_show(run_id)

    # -- reads -------------------------------------------------------------------------

    def _records(self, run_id: str) -> list[dict[str, Any]]:
        found = self.store.find(rr.AGENT_RUN_RECORDS, {RUN_ID: run_id})
        return sorted(found, key=lambda r: r.get("attempt") or 0)

    def op_show(self, run_id: str) -> dict[str, Any]:
        run = self.store.get(RUNS_COLLECTION, run_id)
        view = with_agent_runs(self.store, run)
        return {
            STATUS: run[STATUS],
            "work": step_state(run, WORK),
            "view_work": step_state(view, WORK),
            "history": [h for h in run.get("history", ()) if h.get("step") == WORK],
            "records": self._records(run_id),
        }

    def op_dump(self) -> dict[str, Any]:
        """Every collection and the change log of the in-memory store, as text."""
        backend = self.store._backend  # the whole store, read for the token search
        with backend.lock:
            text = json.dumps({"data": backend.data, "log": backend.log}, default=str)
        return {"text": text, "collections": sorted(backend.data)}


def main() -> int:
    proto = os.fdopen(os.dup(1), "w", buffering=1, encoding="utf-8")
    os.dup2(2, 1)  # anything printed lands in the log, never on the protocol
    sys.stdout = sys.stderr
    logging.basicConfig(
        level=logging.DEBUG, stream=sys.stderr, format="%(asctime)s %(name)s %(message)s"
    )
    session = Session()
    for line in sys.stdin:
        request = json.loads(line)
        op = request.pop("op")
        if op == "quit":
            proto.write(json.dumps({"ok": True, "result": None}) + "\n")
            return 0
        try:
            result = getattr(session, f"op_{op}")(**request)
            answer = {"ok": True, "result": result}
        except Exception:  # noqa: BLE001 - the test reads it and fails, naming it
            answer = {"ok": False, "error": traceback.format_exc()}
        proto.write(json.dumps(answer, default=str) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
