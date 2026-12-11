# D4 acceptance: a culture-rules workflow step dispatches an agent

This stage runs a culture-rules workflow step through culture-rules' run-agent
actor against the built core with the stub harness. Nothing is faked on either
side:

- the core is the real daemon from `core/dist`, on its own temporary socket;
- culture-rules is the real code from a checkout: a stored `agent` actor
  document pinned to the node `thor`, the real router and factory
  (`default_factories`), a real workflow run with one agent step, and real node
  cycles (`Node.run_once`) that drive the wait and cancel hooks.

culture-rules runs in its own interpreter (`rules_driver.py`, driven over
stdin and stdout by `rules.py`). Both repositories have a top-level `tests`
package, and culture-rules keeps process-wide registries, so a separate process
keeps the two code bases' imports apart.

The store is culture-rules' in-memory store. A run against MongoDB is not part
of this stage.

## Run it

Build the core (`cd core && npm ci && npm run build`), then point the stage
at a culture-rules checkout that holds its D4 code:

```bash
CULTURE_RULES_CHECKOUT=/path/to/culture-rules uv run pytest tests/acceptance/d4 -v
```

The interpreter is `CULTURE_RULES_PYTHON` if set, else the checkout's
`.venv/bin/python`, else the interpreter running pytest. culture-rules needs
Python 3.12 or newer and no third-party package. The actor's run tokens go in
a throwaway directory under `$HOME/.local/state`, which is removed afterwards.
culture-rules refuses a token directory under `/tmp`.

`CULTURE_AGENTS_ACCEPTANCE_REPORT=<file>` appends each check's measurements
(run ids, counts, branches) to that file, as in the D1 stage.

## NOT VERIFIED

With `CULTURE_RULES_CHECKOUT` unset, pointing at a checkout without the D4
code, or at one that does not import, every test of the stage is skipped with
a reason that starts with `NOT VERIFIED`. A skip is never a pass. CI has no
culture-rules checkout, so there the stage reads NOT VERIFIED. Only
`test_not_verified.py` runs in CI: it checks the skip mechanism itself.
