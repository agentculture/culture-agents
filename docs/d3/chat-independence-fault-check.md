# Chat independence: the deliberate-fault check

Date: 2026-12-01. Run against commit `36ced57` (branch `runs/d3-api-4`), the commit that added
`tests/acceptance/d3/`.

## What it shows

`tests/acceptance/d3/test_chat_independence.py` claims that stopping the chat server does not
change a run. A test that cannot fail proves nothing, so this check makes the run's worker depend
on the chat connection and shows that the test then fails. It was done once, by hand, and nothing
of it is committed under `core/src`.

## What was done

1. A temporary local patch to `core/src/worker/main.ts`, not committed: when the worker's
   environment names `CULTURE_CHAT_SOCKET` (the test gives the core, and so its workers, that
   variable on purpose), the worker connects to that socket every 200 ms and exits with status 1
   the first time the connection fails.

   ```diff
   +  // FAULT (temporary, never committed): the worker depends on the chat connection.
   +  const chatSocket = process.env["CULTURE_CHAT_SOCKET"];
   +  if (chatSocket) {
   +    const { connect } = await import("node:net");
   +    setInterval(() => {
   +      const probe = connect(chatSocket);
   +      probe.on("connect", () => probe.destroy());
   +      probe.on("error", () => process.exit(1));
   +    }, 200);
   +  }
   ```

2. `npm run build` in `core/`, then the chat test against the development build of culture-chat
   (`CULTURE_AGENTS_ACCEPTANCE_CULTURE_CHAT` pointing at its executable):
   `uv run pytest tests/acceptance/d3/test_chat_independence.py -q -p no:xdist`.
3. The patch was reverted (`git checkout core/src/worker/main.ts`), the core rebuilt, and
   `uv run pytest tests/acceptance/d3 -q -p no:xdist` run again: 6 passed.

## The failing output (real, from step 2)

Both cases failed, SIGTERM and SIGKILL, each with the same assertion. Run ids differ between
the cases and are shown once:

```text
E       AssertionError: stopping the chat server changed no state of any run
E       assert {'thor-tester...', 'unknown']} == {'thor-tester...', 'running']}
E
E         Differing items:
E         {'thor-tester.run.01M8Q858XRNHVWMH9ZCKEK75XG': ['queued', 'running', 'unknown']} != {'thor-tester.run.01M8Q858XRNHVWMH9ZCKEK75XG': ['queued', 'running']}
E         {'thor-tester.run.01M8Q85979DKZPNPZSG3J0DYCD': ['queued', 'running', 'unknown']} != {'thor-tester.run.01M8Q85979DKZPNPZSG3J0DYCD': ['queued', 'running']}
FAILED tests/acceptance/d3/test_chat_independence.py::test_stopping_the_chat_server_leaves_the_runs_to_finish_and_control_accepted[sigterm]
FAILED tests/acceptance/d3/test_chat_independence.py::test_stopping_the_chat_server_leaves_the_runs_to_finish_and_control_accepted[sigkill]
2 failed in 8.76s
```

With the fault, both runs moved from `running` to `unknown` because their workers died when the
chat node went away. Without it, the same test passes.

## What this does not show

Only this one fault was tried (a worker that exits when a chat socket stops answering). A core
that depended on chat some other way, for example through the daemon rather than the worker, or
through something other than `CULTURE_CHAT_SOCKET`, was not tried.
