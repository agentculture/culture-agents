# Handoff: issue #2 reorganization, after D0 and D1

Written 2026-11-25, after D0 and D1 merged and the core's first npm release.
This is working state, not a design document. The authoritative records are:

- the frame and plan under `.devague/` (slug
  `issue-2-cross-repo-reorganization`), with the spec in `docs/specs/` and
  the plan in `docs/plans/`;
- `docs/d0/` (inventory, matrix, decisions, probe, acceptance record,
  boundary audit);
- the delivery summary
  `docs/deliveries/2026-11-24-issue-2-cross-repo-reorganization.md` and the
  derived `docs/current-spec.md`.

## Start here (2026-12-18): every build task of D5 is merged; the live part with the owner is next

Read this entry first; the ones under it are older.

- **Merged** (all squash merged by the owner):
  - embodiment 133 (0.27.0): the plan's embodiment tasks up to `t25`, except `t23`;
  - embodiment 135 (0.28.0, merged 2026-12-18): `t23`, the still strip on top of the chat, with
    its switch `EMBODIMENT_CONTEXT_STRIP`, off by default. A review on 2026-12-18 found two
    defects (points that arrive while the context is still being embedded were not drawn; a
    theme change redrew in the old colours); both are fixed with tests that failed first;
  - culture-agents 43 (0.22.1);
  - embeddings-tumbler 17 (0.15.0, `strip.tone`) and 18 (0.15.1: SonarCloud's four findings,
    and a browser test that failed at random because its measuring window took in a
    neighbouring dot). Embodiment pins the viewer at exactly 0.15.0; 0.15.1 changes only the
    version string in the shipped file. Its publish run on main failed once on an older
    test (`test_the_log_line_names_method_path_op_status_and_length`, a broken pipe in the
    test's server) and passed when run again; 0.15.1 is on PyPI.
- **The live unit** (the owner's go of 2026-12-16 was "step by step": ask before each lane):
  - step 1 is done (2026-12-16): the unit moved from 0.25.1 to 0.27.0 with no D5 setting, down
    for 8 seconds. Every new lane read off, no inlet credential file was written, the ledger
    had 123 entries before and after. The state directory was copied beforehand to
    `embodiment-backup-2026-12-16-before-0.27.0` beside it. Roll back of this step: put the
    unit's checkout back on 0.25.1, which is what it ran, and restart. Once 0.28.0 is on the
    unit, the roll back is to 0.27.0.
  - 0.28.0 is on the unit (2026-12-18, down 7 seconds), from the merge commit of 135, with
    every lane reading off afterwards. State was copied first to
    `embodiment-backup-2026-12-18-before-0.28.0`. Roll back: the checkout back on 0.27.0.
  - the inlet is on (2026-12-18): `EMBODIMENT_EVENT_INLET=on` in the unit's environment file
    (a copy from before the change is beside it, ending `.before-inlet-2026-12-18`). The
    credential file was minted with mode 0600 and the ledger got its one expected entry
    (`http-inlet-credential-created`). One quiet test event was accepted, the same id again
    was a duplicate, a caller with no credential got 401, one arrival is kept and unseen in
    a default conversation the event opened, and no turn started. The credential is handed
    to no relay yet (`t26`). `status["arrival_audio"]["tones"]` reads `{"level": 1}` after
    the quiet event, where the rollout document says it stays empty: read it as one arrival
    not played because of its level, and check the wording at the acceptance.
  - not done: a real conversation with her since the upgrades (asked of the owner); the test
    arrival seen on the page; any other lane.
  - the rollout's order (`docs/rollout-d5.md` in embodiment): the inlet with one test event;
    her own turns and the speech level; the runs lane (also needs Gwen on the core's
    allow-list and the upgrade of the installed core, each its own go); push; the run-claim
    check. The strip's switch is one more.
- **The owner's decisions of 2026-12-18:**
  - deviation `d7` is approved ("d7 yes"): every point handed to the viewer carries an empty
    label and fixed constants for the fields the viewer's contract requires, because the
    released viewer refuses a point without a label field; and the strip has its own switch;
  - 0.28.0 on the live unit and the inlet as the first lane, with one test event ("approved
    as recommended"). Every later lane still needs his word.
- **Next, in order:**
  1. his go for the next lane (her own turns and the speech level);
  2. `t26`: the relay guide and the live culture-rules configuration with run events on;
  3. `t27` and `t28` on the rig (latency, silence, the 0.2 s barge-in bound);
  4. `t29`: the live acceptance and its record; then `validate-delivery` and
     `summarize-delivery`.
- **Also open:** issue 44 here (a CLI verb to clear npm's staged development versions; until
  then the personal skill `npm-clear-staging`, and the owner approves each reject with his
  one-time code); embodiment issue 132 (intermittent tests).
- **Test instances on the development machine** (state in the session's scratchpad, which a
  reboot wipes): Gwen from the `d5-strip` worktree on port 18825 with every switch on except
  push, against a private core; an older one from the old `d5` worktree on 18823; the strip
  pages on 18824. Stop them when the owner is done.
- **Worktrees that can be removed** (all merged): embodiment `gwen-next`, `d5b`, `d5-page`,
  `d5-points`, `d5-claims`; embeddings-tumbler `strip-tone` and `sonar-fake-dom`. Embodiment
  `d5-strip` and the old `d5` only after the test instances that run from them are stopped.
  Never touch embodiment's main checkout, nor `gwen-live`, which the live unit runs from.
- **Not verified, for the acceptance:** as listed in the entry of 2026-12-16 below, and: the
  two fixes of 2026-12-18 in a real browser; the strip in the dark theme and on a phone.

## 2026-12-16: embodiment 133 was reviewed and fixed; three pull requests waited for the owner

This entry is older; the pull requests it lists are merged.

- **What changed on 2026-12-16** (embodiment 133, tip `01d130d`, 6893 passed):
  - a review of the whole pull request (verdict: request changes) found three defects and
    eleven smaller ones; all are fixed in 133 except one the owner left open (below). The
    review is `pr133.md` in the reports directory beside the briefs. Issue 134 is fixed in 133.
  - the owner's decisions: the event inlet is a lane with its own switch,
    `EMBODIMENT_EVENT_INLET`, off by default, and no credential file is written while it is off
    (`d5`); the default conversation for events starts as the conversation the owner is in
    (`d6`). Both were tried on the test instance.
  - decided by the owner on 2026-12-16: the decision model that gates a start is shown the task
    only, not the repository's name or the harness (finding S4 of the review; left as it is).
    Nothing of the review waits for him now.
  - culture-agents 43: its `npm-stage` job failed because npm held 100 staged development
    versions of the core (its limit). The owner rejected them on 2026-12-16 with the script of
    the personal skill `npm-clear-staging` (a reject needs his one-time code); all checks pass.
    Every pull request push stages one more, so it fills again; issue 44 asks for a CLI verb.
  - the test instance on port 18825 now needs `EMBODIMENT_EVENT_INLET=on` at its start.

- **Open pull requests, all waiting for the owner to merge:**
  - embodiment 133 (0.27.0, branch `feat/d5-runs-lane`): every embodiment task of the plan up to
    `t25` except `t23`, the default conversation for events, the run-claim check, and the fixes of
    three independent reviews. Check its checks and SonarCloud before telling the owner it is green.
  - culture-agents 43 (0.22.1, branch `runs/d5-wave3`, worktree `d5-wave3`): the long-wait fix,
    reviewed and fixed; this note and deviations `d1` to `d4` are on that branch.
  - embeddings-tumbler 17 (0.15.0, `feat/strip-tone`, worktree `strip-tone`): `strip.tone(values)`.
- **The owner's decisions of 2026-12-15** (all eight are answered; `d1` to `d4` are recorded with
  `devague deviate`, the others confirm what was built; `d5` and `d6` are of 2026-12-16):
  1. the gate's decision gets 2.5 s, then the core its 2 s (`d2`);
  2. an approval by words is judged from the owner's words alone;
  3. keep `pywebpush`;
  4. a quiet event starts nothing;
  5. no fallback model for an event's turn;
  6. a decision-model check of replies that claim a run action, in this pull request (`d4`);
  7. "1 default conversation by default, but side conversations allowed. Default conversation
     can change (Move to another one or create a new one)" (`d1`). Answered on 2026-12-16 (`d6`): the default starts
     as the conversation the owner is in; with no live conversation the event opens one;
  8. every new lane is off until the operator turns it on (`d3`). Standing rule: an upgrade must
     not change how Gwen behaves.
- **Next, in order:**
  1. the owner merges the three pull requests; embeddings-tumbler 0.15.0 is released;
  2. `t23`, the still strip on top of the chat (brief `t23.md` in the briefs directory), its own
     small embodiment pull request;
  3. `t26` to `t29` with the owner: the live culture-rules configuration and run events on, the
     rig (latency, silence, the 0.2 s barge-in bound), the allow-list entry, the acceptance.
     Each live act needs the owner's go at that moment, the upgrade of the installed core too.
- **Embodiment worktrees** (under the sibling directory named `.worktrees.embodiment`): `d5b`
  holds `feat/d5-runs-lane`; `d5-page`, `d5-points`, `d5-claims` and the old `d5` are merged
  and can be removed once the pull request is merged. The main checkout has uncommitted files
  that are not ours: never touch it, nor the live unit.
- **Follow-ups filed in embodiment:** issue 132 (intermittent tests, five by now) and
  issue 134 (an event that names an agent's conversation; fixed in 133, close it at the merge).
- **Not verified, for the acceptance:** an arrival's tone and words and a spoken correction
  through a real speaker; the 0.2 s barge-in bound; the context's points against a real
  embedding backend; push from the built page to the owner's phone; a real arrivals file from
  the live unit through the migration; the rollout and roll back on the live unit; a hold of
  12 hours.
- **Running on this machine from the main agent's tests** (stop them when the owner is done;
  their state is in the session's scratchpad, which a reboot wipes): Gwen from the `d5-page`
  worktree on port 18825 of the tailnet address (runs lane, proactive turns and the run-claim
  check on, against a private core on a socket under the runtime directory, `ca-t4`); an older
  one on 18823; the strip pages on 18824.
- **How reviews went this time:** three independent Claude agents each found real defects that
  tests had not; the OpenCode cortex review ran 37 minutes past its 45 and, continued in the
  same session, gave a partial report with its subagents' work lost. Stop a cortex run at its
  deadline and continue the session with "write the report now".

## Earlier (2026-12-13): D5 is being built; wave 1 is out

**Gate 2 is passed.** The owner squash merged pull request 41 (0.21.4) and said "Let's go" to the
split as proposed, on 2026-12-13. Cross-repository work in embodiment and embeddings-tumbler was
approved for that session; a new session asks again before working there or in culture-rules.

- **Wave 1 (started 2026-12-13):** `t1` and `t2` are the main agent's (`t2` needs the owner at
  the phone); `t3`, `t5`, `t8`, `t9`, `t11`, `t13`, `t14` on sonnet and `t6`, `t10` on opus, one
  task agent each, each in its own worktree.
- **Branches and worktrees** (all under the sibling directory named `.worktrees.` plus the
  repository's name):
  - culture-agents: the wave's branch `runs/d5-wave1` (worktree `d5-wave1`; `t1` and the records
    are written there), task branches `runs/d5-t3-client` and `runs/d5-t5-callers`;
  - embodiment: the delivery's branch `feat/d5-runs-and-arrivals` (worktree `d5`), task branches
    `feat/d5-t8-run-book`, `feat/d5-t9-arrivals-store`, `feat/d5-t10-stay-silent`,
    `feat/d5-t11-context-chunker`, `feat/d5-t13-bus-kinds`, `feat/d5-t14-event-inlet`;
  - embeddings-tumbler: `feat/still-strip` (worktree `d5-still-strip`), a pull request of its own.
- **State on 2026-12-13, late evening, written for a context compaction (superseded by the
  entry above).**
  - **The request in force:** the owner said "Let's go" on the split on 2026-12-13 and drives
    D5 through the plan's waves; he tests on his phone as parts land and decides design points
    as they come up. His approval of work in embodiment and embeddings-tumbler was given in
    that session: a new session asks again before touching those repositories or culture-rules.
  - **Merged and released:** culture-agents 0.22.0 (pull request 42), embodiment 0.26.0 (131),
    embeddings-tumbler 0.14.0 (16). Lapse `l5` is approved.
  - **Open pull requests, waiting for the owner to merge:**
    - culture-agents 43 (0.22.1, branch `runs/d5-wave3`, worktree `d5-wave3`): a question from
      a Claude Code run could not be answered after 10 minutes (the adapter's hook timeout,
      measured); the driver now sets it above the worker's 12 hours and refuses a lost answer
      with `conflict`. Reviewed; three SonarCloud issues in a test helper were fixed in the
      last push: check its checks again.
    - embeddings-tumbler 17 (0.15.0, `feat/strip-tone`, worktree `strip-tone`): the strip
      shows old to new (`strip.tone(values)`), the owner's variant C; green.
  - **embodiment, branch `feat/d5-runs-lane`, worktree `d5b`, at `78922cc`, NOT pushed, no
    version bump yet (it will be 0.27.0):** plan tasks `t7`, `t12`, `t15`, `t16`, `t17`, `t18`,
    the decision-model gate, and three rounds of review fixes. Suite 6087 passed, 2 skipped;
    lint clean. Live records of 2026-12-13 are in its `docs/live-test-results/`.
    - What works live on a test instance (Hebrew, role `cortex`, a real Claude Code run on a
      private core): start a run by asking for work, stop it, steer and answer by words (a
      one-word answer included), Gwen speaks up unprompted when a run asks or ends and when a
      relayed event arrives through the inlet; an event that gives orders is reported, not
      obeyed.
    - **Next there, in order (`embodiment/daemon/app.py` is edited by one agent at a time):**
      `t19` an arrival in the audio (opus; brief written, hooks named in the interface notes),
      `t20` the context's points for the strip, `t21` arrivals in the chat with the unread
      mark and the catch-up, `t22` the runs view, `t23` the strip on the page (needs
      embeddings-tumbler 0.15.0 released), `t24`, `t25` (README, CLAUDE.md, release docs), then
      an independent review of `t18` and the last fix round (neither is reviewed yet), a
      version bump, and the pull request. Then `t26` to `t29` with the owner (live
      culture-rules configuration, the rig, the acceptance).
    - Known limits to carry into the page tasks and the pull request text: the model can claim
      it sent an answer without calling the tool (seen once); a chosen silence and an arrival's
      mark do not survive a reload; the first line of a long reply slides under the two round
      buttons at the top of the thread; the strip's fit runs on the main thread.
  - **The owner's decisions of 2026-12-13:** run control is gated by a decision model, not by
    word rules ("there is no end to it"): `embodiment/runs/gate.py` asks the gateway's
    `decider` role two questions about the operator's own words and the proposed action;
    measured 101 of 105 with no wrong act (`2026-12-13-decider-gate.md` in embodiment; the
    wording is tuned on the same list it is measured on). The strip's colour: variant C, cool
    to warm, muted.
  - **Waiting for the owner (he has been asked each; none answered yet):**
    1. a deviation from the spec's 2 seconds for a start: the decision has its own 2.5 s
       deadline before the call's 2 s (obligation `o2`); record it with `/deviate` when he
       approves;
    2. an approval by words is decided from his own words alone (built as the default, one
       switch in `gate.py`);
    3. web push: keep `pywebpush` (17 new packages, `aiohttp` among them) or write the send
       with `cryptography` alone (recommended);
    4. a quiet relayed event should start no conversation (recommended; today every event that
       names no conversation starts one);
    5. what an event's turn does when the persona's default model is unavailable (today it is
       empty and nothing tells him);
    6. whether to build a check for a reply that claims an action no tool performed.
  - **Running on this machine from the main agent's tests** (stop them when the owner is done;
    their state and helper scripts are in the session's scratchpad, which a reboot wipes):
    Gwen from `d5b` on port 18825 of the tailnet address (runs lane on, pointed at a private
    core on a socket under the runtime directory, `ca-t4`, started from the main checkout at
    0.22.0, so the 10-minute defect shows there); Gwen from the old `d5` worktree on port
    18823; the strip pages on port 18824. A `pkill` of the private core was refused by the
    permission system once; `kill` of its process id worked.
  - **How the work is done:** one task agent per task (sonnet, or opus where a turn or a driver
    changes; never fable), each in its own worktree under the sibling directory named
    `.worktrees.` plus the repository's name, briefed from `devague plan waves --json` with the
    shared rules file; the main agent merges after the suite passes, tries the thing live on a
    test instance, has an independent agent review the code (not its conclusions), and has
    findings fixed before a pull request. OpenCode cortex reviews overran a 45-minute budget by
    hours twice and stopped once without a report: set a timer, or use independent Claude
    agents for a second read. The owner also wants the OpenCode worker model to follow new
    usage pages unaided, and live use of what is built.
  - **Records:** every task agent's report, review and tester output, the briefs, the shared
    rules file and `wave1-interfaces.md` (what each task built, for later briefs) are in the
    acceptance directory outside the repository, `d5-briefs` and `d5-briefs/reports`.
  - **Seen and not ours:** this machine's gateway has no local model backend reachable, so the
    persona's default role, speech output and recall fail on the test instances (`cortex` and
    `decider` are served by other machines). Embodiment has three tests that fail now and then
    (issue 132 there names two; the third is `test_audio_host.py`'s unreaped-child test).
- **State on 2026-12-13, midday (superseded by the entry above): three pull requests were open; they waited
  for the owner to merge.**
  - culture-agents 42 (0.22.0): `t1`, `t3`, `t4`, `t5`. The ask path is built in both drivers
    and ran live once per harness (`docs/d5/ask-path-live.md`; the Claude Code run was repeated
    on the final code). The reference client's README was followed unaided by the worker model
    twice.
  - embodiment 131 (0.26.0): `t2`, `t8`, `t9`, `t10`, `t11`, `t13`, `t14`, plus what the live
    tests asked for: `silent: true` on the chat answer and a "Silent" mark on the page, the
    explain text for silence and the inlet, Hebrew direction in the chat page, and no document
    pan on a finger drag. The owner confirmed the mark, the alignment and the scrolling on his
    phone.
  - embeddings-tumbler 16 (0.14.0): `t6`, the still strip and the provenance option.
  - Each had two reviews (an OpenCode cortex review, then an independent review of the later
    commits) and a `/code-review` report; the reports and the testers' outputs are in the
    acceptance directory, `d5-briefs/reports`. Cortex reviews overran a 45-minute budget by
    hours twice and one stopped without a report: set a timer and stop them.
  - **Next:** when 42 merges, `t7` (the cited client in embodiment, naming the commit on main),
    then wave 3 (`t12`, `t15`). Later embodiment work starts from main after 131 merges.
  - **Open with the owner:** lapse `l5`; the strip's old-to-new colouring (four variants were
    shown; the owner suggested blue to red, the main agent recommended ink only or a muted cool
    to warm) and whether it goes into 16 or a follow-up; one or several embodiment pull
    requests (several was assumed).
  - **For the page tasks (`t21` to `t23`):** a silence leaves no record, so the mark is gone
    after a reload; the first line of a long reply slides under the two round buttons at the top
    of the thread; the strip's fit runs on the main thread (about 70 ms for 1,000 real vectors,
    about 300 ms for 1,000 of noise), so keep the context to a few hundred points.
  - **Test instances the main agent started, to stop when the owner is done:** Gwen's D5 branch
    on port 18823 of this machine's tailnet address (state in the session's scratchpad, mesh
    off, role `cortex`), the strip example on port 18824, and a private core on a socket under
    the runtime directory (`ca-t4`).
  - **Seen and not ours:** this machine's model gateway had every local backend unreachable on
    2026-12-13, so the persona's default role and speech output failed on the test instance.
- **State on 2026-12-13, about 01:00 (superseded by the entry above):** all of wave 1 is built and merged on the local branches
  above; nothing is pushed and no pull request is open.
  - culture-agents `runs/d5-wave1` (0.22.0): `t1` (`docs/d5/ask-path-probe.md`: both harnesses
    ask, hold and take an answer; the D2 record already said so; lapse `l5` is proposed and is the
    owner's to confirm), `t3`, `t5` (two posts are live: a comment on embodiment issue 130 and
    embeddings-tumbler issue 15). Full suite 2654 passed, 19 skipped.
  - embodiment `feat/d5-runs-and-arrivals`: `t8`, `t9`, `t10`, `t11`, `t13`, `t14` and the record
    of `t2` (`docs/live-test-results/2026-12-13-web-push-probe.md`: the push reached the owner's
    phone, the worker updated). Full suite 5253 passed, 2 skipped; web 629 passed (one chat test
    failed twice under a load average of 48 and passed when the machine was quiet). No version
    bump there yet.
  - embeddings-tumbler `feat/still-strip`: `t6`, version 0.14.0, one commit.
  - Reviews before the pull requests: OpenCode cortex, 45-minute budget, at most two at a time.
    The embodiment and embeddings-tumbler reviews were started at 00:41; culture-agents is next.
  - Wave 2: `t4` (opus) is running in worktree `d5-t4-ask-path`, branch `runs/d5-t4-ask-path`,
    cut from `runs/d5-wave1`; its live run per harness is the main agent's, recorded in
    `docs/d5/ask-path-live.md`. `t7` waits for the culture-agents pull request to merge, so the
    cited client can name a commit on main.
  - The interfaces the wave 1 agents built (for later briefs) are in the acceptance directory,
    `d5-briefs/reports/wave1-interfaces.md`.
  - The push probe borrowed the third example site's tunnel with the owner's go; that site was
    stopped for the test and is running again. The probe's branch in embodiment is
    `probe/d5-web-push` (worktree `d5-t2-push-probe`, removable).
- **Merging:** task agents commit and never push. The main agent merges each task branch into
  the repository's branch above after the task's tests pass before and after, removes the
  worktree, and opens the pull request; the version is bumped once per pull request.
- **Briefs:** each task's text quoted from `devague plan waves --json`, with one rules file for
  all agents, is kept in the acceptance directory outside the repository (`d5-briefs`), beside
  the status page's source.

## Earlier (2026-12-12, evening): D5 was planned and the split waited for the owner's go

(Superseded on 2026-12-13 by the go above.) The owner's words then: "Wait for me to approve - no go given
yet. I want to see the assignment and think." No worktree and no task agent exists. The next
action is the owner's: a go, or edits to the split.

- **Gate:** D5 (embodiment integration). D4 was accepted by the owner on 2026-12-12.
- **Records, all on branch `runs/d5-embodiment-integration`, pull request 41 (0.21.4, open):**
  - spec: `docs/specs/2026-12-12-d5-embodiment-integration.md` (frame `d5-embodiment-integration`:
    86 claims, 68 conditions, 45 scope findings, 16 approved obligations `o1` to `o16`, 4 approved
    lapses `l1` to `l4`, 4 parks `v1` to `v4`);
  - plan: `docs/plans/2026-12-12-d5-embodiment-integration.md` (29 confirmed tasks, 13 waves, 7
    risks `r1` to `r7`);
  - split proposal, not approved: `docs/plans/2026-12-12-d5-embodiment-integration-split.md`
    (opus for `t4`, `t6`, `t10`, `t15`, `t17`, `t19`; sonnet for the other 17 subagent tasks; the
    main agent for `t1`, `t2`, `t26` to `t29`);
  - design: `docs/d5/design/` (five files), the canvas "Gwen's page for D5"
    (<https://claude.ai/artifact/XPVu2m93tHFZRMMAYtCMxH>), and a copy in the acceptance directory
    outside the repository, beside the status page's source.
- **Pull request 41:** after the last push check SonarCloud again (it failed on `role="img"`
  spans in the design files, replaced by svg dots with a title) and the `test` job that runs the
  scanner. Qodo is paused (the workspace is out of credits). Commits there are authored as the
  owner by `-c user.name` and `-c user.email` on the command line, because git has no identity
  configured on this machine.
- **What D5 is (the owner's decisions of 2026-12-12):** Gwen starts a run from spoken or typed
  words, at once, and "stop" cancels; chat means Gwen's own text interface; events reach her
  through culture-rules (a rule, a workflow, `http.call` to an inlet with its own credential);
  she reads the runs she started herself; issue 90 is in D5; arrivals show in the chat at once and
  are heard as a tone and then her words at a gap; proactive turns ship on; web push is in D5
  (pywebpush and cryptography approved for embodiment); a real ask path for Claude Code and
  OpenCode is in D5; the still embeddings strip sits on top of the chat, collapsible, built
  through embeddings-tumbler, and comes before the moving view; its points are the context,
  cut by sentence similarity; a phone app is postponed to a new set of work; the same strip for
  culture-chat is D6 or later. Cross-repository work is approved for that session only: ask
  again in a new session before working in embodiment, embeddings-tumbler or culture-rules.
- **Design rules from the owner:** one word with a dot, not a phrase; colour only in the dots
  and one accent.
- **When the go comes:** wave 1 is `t1`, `t2`, `t3`, `t5`, `t6`, `t8`, `t9`, `t10`, `t11`, `t13`,
  `t14`. Worktrees go under the sibling directory named `.worktrees.` plus the repository's
  name, with work-scoped branch prefixes; embodiment work starts from its main in new worktrees
  (its checkout has uncommitted and untracked files that are not ours, and its live unit runs
  0.25.1 from a detached worktree). Briefs quote `devague plan waves --json` verbatim and name
  each repository's CI gates. `t15` to `t20` are a chain: they share `embodiment/daemon/app.py`.
- **The owner is needed for:** `t2` (web push on the phone), `t26` (the live culture-rules
  configuration and turning run events on), `t27` and `t28` (the rig), `t29` (the allow-list
  entry and the acceptance).
- **After an export:** put the bare angle-bracket tokens of the claim lines in backticks again
  in the spec, or markdownlint fails. Never write a per-user dot path in this note: the harness
  smoke check fails on it.
- **Still open from D4:** the Claude token on the aarch64 machine (the owner's step), the two
  nodes not on the culture-rules release (after D5), follow-ups E and G.
- **Status page:** the D5 tab has the assignment table; republish after every change.

## Earlier (2026-12-12): D5 from scope to plan, as it happened

- The owner accepted D4 on 2026-12-12 ("D4 accepted, let's /scope D5"). Recorded in
  `docs/d4/acceptance.md`, the delivery summary and the five prompt files, on branch
  `runs/d5-embodiment-integration` (not committed, no pull request: the owner has not asked).
- D5 frame: `d5-embodiment-integration` (`.devague/frames/`), the current frame. The scope leg is
  done in two rounds: 29 findings (`s1` to `s29`), 34 proposed claims (`c2` to `c25`, `c28` to
  `c37`), two requirements stated by the owner (`c26`, `c27`), and nine open questions (`q2` to
  `q10`, each with a recommendation). The announcement `c1` was reworded and reads proposed again.
  Nothing is built.
- Owner, 2026-12-12 (second message): chat in D5 is Gwen's text interface (`q1` resolved, `c3`
  reworded); Gwen also starts or continues a conversation on events of workflows, agents and chat
  (`c26`); events reach her through culture-rules, which catches an event a surface raised and
  relays it by a workflow (`c27`); surfaces named: culture-agents, culture-chat, culture-library,
  pocket (read as pocketsync and its pocketchat site, to be confirmed), xteink.
- Owner, 2026-12-12 (third message): issue 90 is added to D5 now (`c38`, `q3` resolved, `c13` and
  `c24` reworded), and an event must show in the chat and the audio in a better way than a fixed
  notice, also mid conversation (`c39`). My proposal is `c40` to `c44` with `q11` and `q12`: the
  arrival is written to disk and shown in the chat at once; Gwen takes it into the running turn
  or starts a turn; in the audio a tone, then her words at the next gap, never over the operator;
  a stay_silent tool on every turn, measured on the rig. Counts now: 30 findings, 39 proposed
  claims, 4 stated by the owner, 10 open questions (`q2`, `q4` to `q12`).
- Owner, 2026-12-12 (fourth message): "Confirm recommendations, accept for q4 - yes in D5.
  proactive turns ships on, push to the phone (web) in D5. Phone actual app - via D5.5 follow up."
  Recorded: `q2` and `q4` to `q12` resolved; `c45` (a real ask path for Claude Code and OpenCode
  in D5), `c46` (proactive turns ship on), `c47` (web push in D5), `c48` (a phone app is D5.5,
  not D5); `c6` reworded. The answers closed the questions, not the claims: 41 claims are still
  proposed and need the owner's word. One new question, `q13`: web push needs elliptic-curve
  cryptography, which embodiment's dependency rule does not allow today (`c49`; recommended: the
  `cryptography` package). Counts now: 31 findings, 41 proposed claims, 8 stated by the owner.
- Owner, 2026-12-12 (fifth message): `q13` resolved: pywebpush and cryptography are approved for
  embodiment, as needed; the owner adds the web app to the home screen; the phone app is
  postponed completely to a new set of work (`c48` reworded, no longer "D5.5"). No question is
  open. The 41 proposed claims still need the owner's word.
- Owner, 2026-12-12 (sixth message): "Claims accepted. confirm all, and /think and demo the web
  design via a new artifact so it can be part of the spec." Done: the 43 proposed claims are
  confirmed; the design canvas "Gwen's page for D5" is published
  (<https://claude.ai/artifact/XPVu2m93tHFZRMMAYtCMxH>), with its five files copied to
  `docs/d5/design/` and to the acceptance directory outside the repository (`c51`); the
  frame has an audience, before and after states, a reason and seven success signals (`c52` to
  `c62`) and one condition per claim (`h1` to `h49`), all proposed; two unknowns are parked
  (`v1`: the Claude Code driver and a question; `v2`: web push behind Cloudflare Access). The
  review list is `.devague/reviews/d5-embodiment-integration.md`.
- Owner, 2026-12-12 (on the design): high semantic density (one word with a dot, not a phrase)
  and contained colour (dots and one accent, no coloured surfaces). The canvas and both copies
  were redrawn to it; recorded as `c63` (confirmed) with `h50` (proposed).
- Owner, 2026-12-12 (on the design, second note): the embeddings tumbler goes on Gwen's main
  screen, small, dots only (`c64`); the same in culture-chat is a follow-up at D6 or later
  (`c65`). Drawn on `Main.dc.html`. Finding `s32`: the viewer (`@culture.dev/embeddings-tumbler`
  0.13.0) hides controls and search by mount options, but its provenance block cannot be
  removed. Proposed: `c66` (mount the released file, vectors with no text), `h51`, `h52`. Open
  questions: `q14` (the provenance block) and `q15` (which points), each with a recommendation.
- Owner, 2026-12-12: "the points reflect the context with semantic chunking" (`q15` resolved,
  `c67`). Proposed: `c68` (the context is chunked by meaning and embedded off the turn thread),
  `h53`, and `q16` (how "by meaning" is decided; recommended: sentence embeddings with a measured
  similarity threshold). Finding `s33`: nothing in embodiment chunks a context by meaning today.
- Owner, 2026-12-12: the viewer is a collapsible view at the top of the chat window, under the
  menu bar; on scroll the viewer and the input stay and only the history scrolls (`c69`
  confirmed, `h54` proposed). Redrawn on `Main.dc.html` and `PhoneChat.dc.html`.
- Owner, 2026-12-12 (last messages): "confirm all ... claims approved, and conditions approved";
  the embeddings-tumbler work is ours, with a pull request there, and cross-repository work is
  approved for this session (`c70`); the still strip of the design is added through
  embeddings-tumbler (`c71`) and Gwen's page uses it at first, instead of the moving view
  (`c72`). `q14` and `q16` resolved as recommended. The frame converged and the spec is exported:
  `docs/specs/2026-12-12-d5-embodiment-integration.md` (72 claims, 55 conditions, 33 findings,
  parks `v1` and `v2`). Two things to know: `h55` on `c67` carries the text the owner approved
  as `h53`, attached and confirmed by me to pass the gate (told to the owner); and after every
  `devague export` the bare angle-bracket tokens in two claim lines must be put in backticks
  again (the scope findings are fixed in state).
- `/challenge` run on 2026-12-12 at the rigorous depth (owner: "And add obligations"). Filed, all
  proposed: lapses `l1` to `l4`; rewordings of `c34`, `c37` (the inlet gets a credential of its
  own, never the install secret) and `c66`, `c68` (the still strip first); findings `c73` to
  `c86` with conditions `h56` to `h68`; questions `q17` (a spoken request starts a run at once?)
  and `q18` (proactive speech with others in the room?); parks `v3`, `v4`; obligations `o1` to
  `o16`; scope entries `s34` to `s45`, the last one listing what the pass did not read. The
  frame is open again until the owner adjudicates; then `converge`, `export` (and put the bare
  angle-bracket tokens of the claim lines in backticks again), then `/spec-to-plan`.
- What the surveys found, in short: nothing in embodiment starts a run or takes an event; Gwen's
  live unit (0.25.1, a detached worktree; main is 0.25.3) and the core run on this machine under
  one user; the mesh ask book and the mesh agent turn are the models for a run book and for a turn
  the operator did not start; the relay needs no new code in culture-rules (a rule per type, a
  workflow, `http.call` on an actor on this machine) and its code may not name Gwen; three
  surfaces raise bus events today (culture-agents, off on this machine; culture-library, one
  event; pocketsync) and three do not; a run event carries no content; the page has no unread
  notion; the reference client lacks steer, answer, list and the event stream; there is no latency
  baseline. The culture-rules checkout here is four commits behind its main.
- The owner adjudicated the challenge pass ("confirmed all, as recommended, and accepted
  lapses"): `q17`, `q18` resolved, `c73` to `c86`, `h56` to `h68`, `o1` to `o16`, `l1` to `l4`
  confirmed; the spec was exported again. Pull request 41 (0.21.4) holds these records.
- `/spec-to-plan` run on 2026-12-12: plan `d5-embodiment-integration`, 29 proposed tasks (`t1` to
  `t29`) in 13 waves, 7 risks (`r1` to `r7`), all 136 targets covered. Repositories: embodiment
  (`t2`, `t7` to `t25`), culture-agents (`t1`, `t3` to `t5`), embeddings-tumbler (`t6`), the live
  culture-rules and the rig (`t26` to `t29`). `t15` to `t20` are a chain because they share
  `embodiment/daemon/app.py`. The plan state is not committed (pull request 41 holds the spec).
- The owner confirmed the 29 tasks ("confirm all, and /assign-to-workforce"); the plan is exported
  (`docs/plans/2026-12-12-d5-embodiment-integration.md`) and the split is written with my proposal
  (`docs/plans/2026-12-12-d5-embodiment-integration-split.md`): opus for `t4`, `t6`, `t10`, `t15`,
  `t17`, `t19`; sonnet for the other subagent tasks; the main agent for the probes and the live
  work (`t1`, `t2`, `t26` to `t29`). **No go is given**: the owner said "Wait for me to approve -
  no go given yet. I want to see the assignment and think". Do not create a worktree or start an
  agent before the owner approves the split.
- Next: the owner's go or edits on the split; then wave 1.
- Embodiment work is filed as issues there and built as part of this project (decision `c61` of
  D2); its checkout has uncommitted and untracked files that are not mine: do not touch them.
- Still open from D4: the Claude token on the aarch64 machine (owner's step), the two nodes not
  on the culture-rules release (after D5), follow-ups E and G.

## Earlier start (2026-12-12): D4's open list is closed except three items; D4 awaits the owner's acceptance

- Merged: culture-agents 36 to 39 (0.21.2); culture-rules 156 to 159 (0.50.0). culture-rules
  0.50.0 is rolled out on the main machine and the two aarch64 machines; the owner let me drive
  the rollout with `culture-rules rollout` (the release's own CLI in
  `$HOME/.local/share/culture-agents/acceptance/rules-release/`, `cr50`).
- Open, in order of weight: the owner's acceptance of D4; a real harness on aarch64 (the
  machine is prepared; the owner puts the Claude token in its secret manager and creates the
  `claude-sub` provider, `docs/openshell-install.md` section 4, then one run closes it); the two
  nodes not on the release (deferred by the owner to after D5).
- Test actors, workflows and run branches are removed. Evidence filed after the owner's
  approval of the records (e25 onward) is proposed.
- Next gate: D5 (embodiment). It starts with `/scope` on the embodiment repository, on the
  owner's word.

## Earlier start (2026-12-11, late evening): D4's open list is being closed; two pull requests are open

- Merged: culture-agents 36, 37, 38 (0.21.1); culture-rules 156, 157, 158 (0.49.1).
- Open: culture-rules 159 (0.50.0: the three behaviours from the review of 157, five tests, the
  agent run id in the web app) and the culture-agents pull request of this branch (0.21.2: rows
  10 to 13 of `docs/d4/acceptance.md`, the Claude provider steps in `docs/openshell-install.md`,
  the image build without the compatibility copy).
- After 159 merges: build the wheel with the web app (`docs/operations/rollout.md` in
  culture-rules), give the owner the rollout commands, then start a run from the web app and
  read the agent run id on the run's page.
- The owner's words of that evening: records approved (l2 to l11, e1 to e24, o18 to o21, b1);
  the two nodes not on 0.49.0 wait until after D5; the store outage was allowed; an aarch64
  machine was named for the real harness.
- aarch64: that machine has OpenShell, the image and core 0.21.1. Missing: the Claude token in
  its secret manager and the `claude-sub` provider (`docs/openshell-install.md`, section 4).
  Then one run with `--harness claude-code` there closes the item.
- This machine's core reads its image from `harness.json` (`culture-agents-run:nocompat`); the
  file before the change is beside it.
- Test actors, workflows and run branches are removed last. D4 is not yet accepted.

## Earlier start (2026-12-11, night): D4 is built and run on one real machine; pull request 4 is open

- Merged: culture-agents 36 (0.20.0), culture-rules 156 (0.48.0) and 157 (0.49.0). Open:
  culture-agents 37 (this branch, 0.21.0: the acceptance stage, `docs/d4/acceptance.md`, the
  doctor `sandbox` check, `docs/openshell-install.md`) and culture-rules 158 (guide corrections,
  0.49.1).
- The real machine run (plan task `t17`) is done and recorded in `docs/d4/acceptance.md`: core
  0.20.0, culture-rules 0.49.0 by its own rollout (the owner ran the remote steps; two nodes are
  not on the release), OpenShell 0.1.10 installed again in a durable place, a live step with the
  stub harness and with OpenCode.
- The live culture-rules API is reached with the released CLI and the admin token injected by
  `grant run` (never printed, no env file read).
- Left for the owner: accept D4 or say what is missing; three behaviours from the review of 157
  (a submit answered outside the contract; a long outage failing a blocked step; keeping the
  first machine and socket for an attempt); lapses l2 to l9; whether the test actors, workflows
  and run branches are removed.
- After the last merge: `/validate-delivery`, `/summarize-delivery`, culture-rules issue 154.

## Build state (updated 2026-12-09, late evening): waves 1 to 6 built, no pull request open

- culture-agents, branch `runs/d4-workflow-integration` (local, not pushed): `t1` to `t6` merged,
  version 0.20.0 with its changelog entry, every local gate green (the harness smoke check's live
  stage hangs while the cortex model is down; CI skips that stage). This is pull request 1.
- culture-rules, branch `runs/d4-t14-remove-mesh-actor` in `../.worktrees.culture-rules/d4-t14`
  (from main, version 0.48.0): pull request 2, ready.
- culture-rules, integration branch `runs/d4-agents-actor` in
  `../.worktrees.culture-rules/d4-agents-actor`: `t7` to `t13` merged, full suite 9429 passed.
  No version bump yet: bump after pull request 2 lands (0.49.0), with `deploy/release.json`.
  After pull request 1 merges, update the cited client's source commit in
  `culture_rules/actors/agents_client.py` and `tests/fixtures/culture_agents_contract/SOURCE.json`
  (the digest does not change).
- Wave 6 done (late evening): `t15` merged on the culture-rules integration branch (guide
  `docs/actors/agents.md`, operations page, four prompt files); the OpenCode worker followed the
  guide unaided and a step resumed with its five outputs (stub harness, disposable MongoDB); the
  guide's part 3 was then rewritten and a second worker reading was started. `t16` is on its own
  branch `runs/d4-t16` in `../.worktrees.culture-agents/d4-t16` (for pull request 4, after pull
  request 1 merges): 9 passed with `CULTURE_RULES_CHECKOUT` set to the integration worktree,
  6 NOT VERIFIED skips without it. Only `t17` (the real machine, on the owner's go) is left to build.
- **Owner's go for `t17` (2026-12-09, about 21:35):** "go for 2-4", "real harness opencode",
  "other store members may be checked". That is: after pull requests 1 to 3 are merged, install
  culture-agents 0.20.0 and then culture-rules' release on the x86_64 machine where the core runs
  (restarting the two user units), configure one allow-list entry, one pinned actor and one test
  workflow, and run and record the acceptance; the real-harness run uses OpenCode; the MongoDB
  version of the other store members may be checked. The go covers that machine and those steps
  only. Before the installs still do the read-only check of live stored agent actors' param
  names (`l7`); tell the owner what was read.
- **Review:** cortex is back (owner, 21:25); the review of `t14`'s branch was restarted at 21:30,
  pull request 1's review follows, one run at a time.
- **Earlier, now resolved:** the pre-PR review. The cortex review of `t14` ran 46 minutes and ended
  with no report: the gateway says the cortex model is not served on this machine. Asked the owner:
  bring cortex back, or let Claude subagents review pull requests 1 and 2. No pull request is open.
- Owner decisions today: `c39` (t9's outcomes where the spec was silent are accepted); the
  60-second rule stays as the spec has it. Lapses `l2` to `l9` are proposed, the owner adjudicates;
  the full-suite halves of `l2` and `l3` were corrected by the agents later.
- Before the new code reaches a node (`t17`): read the live stored agent actors' param names
  (`l7`: any of agent_id, harness, checkouts, caller marks the new kind), check MongoDB versions.

## Start here: D4 is ready to build (written 2026-12-09, before a context compaction)

The governing request: the owner said on 2026-12-09 "D3 is done and accepted" and "Let's do D4",
gate D4 of issue 2 (a culture-rules workflow step dispatches an agent through culture-agents),
through the devague flow. Scope, frame, challenge and plan are done and confirmed by the owner.
**Gate 2 is passed: the owner confirmed the assignment and the split on 2026-12-09.** No task has
started; no worktree exists yet. **The next action is wave 1 of the fan-out.**

### The records

- Frame `d4-workflow-integration` (converged): claims `c1` to `c38`, conditions `h1` to `h31`,
  scope entries `s1` to `s29`, obligations `o1` to `o17` (approved), lapse `l1` (approved).
- Spec `docs/specs/2026-12-09-d4-workflow-integration.md`; plan
  `docs/plans/2026-12-09-d4-workflow-integration.md` (17 tasks, 59 targets, all covered); split
  `docs/plans/2026-12-09-d4-workflow-integration-split.md` (owner and model per task).
- The owner's status page, artifact "Issue 2 Reorganization Map"
  (<https://claude.ai/artifact/RoWVa9am389rfeHhFxEpD7>, version 24 or later): tabs Now, D0, D1,
  PR 11 and 12, D2, D3, **D4** (`#d4`), D5 and D6 (`#later`), Map today (`#mapnow`), Map locked.
  Source: `.local/share/culture-agents/acceptance/map/issue-2-map.html` under the home
  directory. Edit it with a script or after a Read, then publish with the artifact's URL. The
  raw file shows every tab at once in a local browser (the published page hides them); for a
  local screenshot prepend a style that hides `[hidden]`. Keep it current after each wave.
- Tracking issue in culture-rules: 154. Its issue 155 (MongoDB 8.0.21 to 8.0.36 cannot start on
  the new kernel; this machine runs 8.0.40; the other store members were not checked) is
  finding `s20` and a check inside `t17`.

### What the owner decided (all 2026-12-09)

- D3 accepted, both parts; its NOT VERIFIED checks stay so. D4 goes first, then D5 and D6.
- A: the core on one machine, the actor pinned to it. B: a step names a clone URL and commit;
  the stored actor maps the URL to a checkout on the core's machine. C: a step receives run id,
  state, final message, branch, commit ids. D: control API 4.2 (a base commit on the local
  submit; the final message in a result). F: the new actor beside the old ones; the unused
  mesh actor and the agentirc extra removed in D4; bridge and colleague actors stay until D6.
  H: one agent principal per culture-rules node; the allow-list is the authority.
- **E and G are follow-ups to close later** (parks `v3`, `v4`): a run's question inside a
  workflow is not in D4; the Jira conversation with the operate role stays on the cultureagent
  bridge. Keep both visible on the status page.
- The audience is also embodiment and other local agents that call the control API directly
  (so the reference client lives in culture-agents, `c34`; D4 builds nothing inside embodiment).
- Nothing fetches a commit into the checkout in D4 (`q6`); the deadline margin is 60 seconds
  (`q7`).

### The fan-out (approved)

Waves: 1 `t1 t8 t9 t14`; 2 `t2 t3 t4 t5 t6`; 3 `t7`; 4 `t10`; 5 `t11 t12 t13`; 6 `t15 t16`;
7 `t17`. culture-agents tasks: `t1` to `t6`, `t16`. culture-rules tasks: `t7` to `t15`. `t17` is
this session's, and nothing is installed or changed on a machine without the owner's go.
Models: opus for `t1`, `t3`, `t10`, `t12`, `t16`; sonnet for the rest; never the newest model
for a subagent.

- Briefs quote each task's summary, instruction, acceptance criteria and covers verbatim from
  `devague plan waves --json`, name the CI gates of the task's repository (SonarCloud and the
  secrets scan included), and say: test first, commit on the branch, run no devague command,
  report any lapse instead of filing it.
- Worktrees: `../.worktrees.culture-agents/<name>` from `runs/d4-workflow-integration`, and
  `../.worktrees.culture-rules/<name>` from culture-rules' `main` (first make an integration
  branch there, for example `runs/d4-agents-actor`, in its own worktree). Branch names start
  with `runs/d4-`. **Never work in the culture-rules checkout itself**: it holds uncommitted
  work of another task (`.devague/` files of qodo-bridge). Remove only worktrees this run made.
- Merge a task only when its tests pass before and after the merge; file a lapse the moment a
  subagent reports one; a divergence from the plan stops the run and goes through `/deviate`.
- Four pull requests, the owner merges each: (1) culture-agents API 4.2, `t1` to `t6`, with the
  records of 2026-12-09 and a version bump (minor: 0.20.0); (2) culture-rules `t14` alone;
  (3) culture-rules `t7` to `t13` and `t15`; (4) culture-agents `t16` and `t17`. Before each:
  every CI gate locally, then a review by OpenCode cortex (one run at a time, 45 minutes).
  Read the bot review comments before calling a pull request ready.
- After the last merge: `/validate-delivery` (the 17 obligations are what it checks), then
  `/summarize-delivery`, then the five prompt files and the status page.

### Plan risks and open parks

`r1` the acceptance suite reports NOT VERIFIED in culture-agents' CI (no culture-rules code, no
store there); `r2` nodes of mixed versions, the machine pin of `t11` is the guard; `r3` what a
sandboxed run can reach was not compared with what bridge steps used (follow-up); `r4` if
OpenCode's driver does not give text and tool outputs in order, `t3` stops and the owner
decides. Frame parks not blocking: `v1` live actors and steps in culture-rules' store unread,
`v5` MongoDB version on the other members, `v6` to `v8` as `r4`, `r3`, `r2`.

### State of the checkout

Branch `runs/d4-workflow-integration` (from `main` at 0.19.9), one local commit with the
records, **not pushed**. No version bump yet (the first pull request makes it).

## Before the acceptance (written 2026-12-09, 01:25 local, before a context compaction)

The governing request is unchanged: deliver gate D3 of issue 2 through the devague flow. Part
two's closing pull request (34, 0.19.8) is merged. What is owed, in order:

1. **Pull request "D3 part two: corrections to the record" (0.19.9)** from
   `runs/d3-part-two-record-fixes`: pull request 34 was merged one commit before the corrections
   its review asked for (dates in local time, the outage check's limit, who can reach the proxy
   socket, what 0.14.1 to 0.14.9 changed). The review threads on 34 already say "fixed", so this
   one must merge. Read its checks and its bot comments, answer every thread, the owner merges.
2. **Done on 2026-12-09:** `/validate-delivery` (evidence `e1` to `e24` and deltas `b1` to `b5`,
   all proposed, waiting for the owner) and `/summarize-delivery`
   (`docs/deliveries/2026-12-02-d3-part-two.md`). Six obligations are only partly asserted by
   tests; the summary's Remaining Work lists the clauses.
3. **The owner's status page**, the artifact "Issue 2 Reorganization Map"
   (<https://claude.ai/artifact/RoWVa9am389rfeHhFxEpD7>): updated on 2026-12-09 (version 16); keep it current. Its source is
   `.local/share/culture-agents/acceptance/map/issue-2-map.html` under the home directory.
4. **Deferred by the owner on 2026-12-09 ("not now", a follow-up kept on the status page):**
   the checks the record marks NOT VERIFIED, and what the drawing does with a room's messages
   after a compaction. Today the drawing shows every message, compacted or not (Decision 11: the
   originals always stay; vectors are per message), and nothing else is built. Both are listed
   on the status page as follow-ups; neither blocks the next gates.
5. **Tidy, with the owner's word where it deletes:** the worktrees
   `../.worktrees.culture-chat/hold-on-no-route` and `../.worktrees.lobes-cli/admission-349`
   (both merged); the test accounts and rooms on the node; the kept previous releases.
6. **The owner's next request (2026-12-09): "continue with the phases and migration"**, that is
   D4 (culture-rules), D5 (embodiment) and D6 (migration and deprecation) of issue 2. Scoped on
   2026-12-09 by reading the repositories (three read-only surveys); nothing is designed.
   - **D4** has the frame `d4-workflow-integration` (now the current frame): the announcement,
     8 proposed claims (`c2` to `c9`), scope entries `s1` to `s8`, and 4 pending questions in
     `.devague/questions/d4-workflow-integration.md` (which gate first; where the core runs for
     culture-rules' nodes; a run's question inside a workflow; what a step receives). Next:
     the owner's answers, then `/think`, `/challenge`, `/spec-to-plan`. The seam is
     culture-rules' `ActorPort` beside `BridgeAgentActor` (`culture_rules/actors/agent.py`);
     culture-agents has no callback, so the node reads the run each cycle from a stored record.
   - **D5** (surveyed, no frame): embodiment starts no run today; a late answer from the IRC
     mesh returns as a fenced block in a later turn (`mesh_asks.py`, the model for a run's
     result). The stopped plan `opencode-subagent` (16 tasks, none built, untracked in that
     checkout) allowed delegation from typed turns only, which the gate's "a voice request
     creates a run" contradicts. Embodiment forbids starting processes and pins dependencies.
   - **D6** (surveyed, no frame): nine groups of the culture CLI drive the old stack; about 130
     repositories declare a resident agent and carry a skill that runs `culture channel
     message`; bots, webhooks, the guest ask agent, rooms, threads and history have no path;
     no test compares culture-agents with cultureagent or agent-lifecycle. The CLI verbs, the
     imports and resident agents in chat do not wait for D4 and D5; archiving cultureagent does.
   - The owner's status page has these on its "D4 to D6" tab.

Working rules that still hold: commit and push only for this delivery's pull requests; the owner
merges; never print a secret or read an env file; one OpenCode run at a time with a 45-minute
budget; subagents on sonnet, opus or haiku; nothing new on a remote machine without the owner's
go; read the bot review comments before calling a pull request ready.

## D3 part two: exercised on the real node, waiting for the owner's acceptance (written 2026-12-09)

Start here. Plan `d3-part-two`: `t10` and `t19` are done as far as the builder can run them;
the record is `docs/d3/part-two-acceptance.md`. The closing pull request from
`runs/d3-part-two-acceptance` (0.19.8) holds the record, `docs/d3/part-two.md`, the five prompt
files and this note; `/validate-delivery` and `/summarize-delivery` follow it.

- **On the node now:** culture-chat 0.14.9 from `main` (five user units: node, bridge, web,
  embed, compact), the culture-agents core as a user unit, lobes model gateway 0.100.0. Two
  restarts of the machine on 2026-12-09: everything came back by itself.
- **Still NOT VERIFIED** (the record gives each reason): a device with no user at the proxy, an open
  browser page through a database stop after the fix, a
  compaction started by the budget, a real harness in chat, the install on a separate physical
  machine, the compact program's pause on the node, the import of people from a real irc-lens
  copy.
- **Open with the owner:** the acceptance itself; the operators list; the drawing as its own
  page; the irc-lens list (14 of 35 undecided); lapses `l16` and `l17`; removing the test
  accounts and rooms and `CULTURE_AGENTS_HARNESS_STUB=1` after acceptance; rotating the gateway
  key at the end of all phases (the owner's word: "by end of all phases").
- **Filed elsewhere:** lobes-cli issues 351 (failover to another checkpoint), 352 (gateway
  upgrade steps), 353 (rollout verify). Not filed: surfacing lane names from a gateway 404 in
  culture-chat's embed and compact logs.
- **Seen once, cause not found:** after the first restart this machine could not reach three
  other machines over the private network (paths over IPv6 link-local); a second restart after a
  system update cleared it.

## D3 part two: what is left before it can be accepted (written 2026-12-07, superseded above)

The governing request is unchanged: deliver gate D3 of issue 2 through the devague
flow. Plan `d3-part-two` had two tasks left, `t10` (the phone, now done with the owner) and
`t19` (acceptance on the real node), then `/validate-delivery` and `/summarize-delivery`. The
record of what was run is `docs/d3/part-two-acceptance.md` on branch
`runs/d3-part-two-acceptance` (committed locally, **not pushed**; `main` has moved to 0.19.7
since, so merge it in before the pull request).
The status page for the owner is the artifact "Issue 2 Reorganization Map"
(<https://claude.ai/artifact/RoWVa9am389rfeHhFxEpD7>, updated 2026-12-07, D3 tab); republish
it from `.local/share/culture-agents/acceptance/map/issue-2-map.html` under the home directory.

### What runs on the real node now

- culture-chat 0.14.6 from `main`: the chat node, the run bridge and the web program, three
  user units, enabled and active; the web program behind the private network's proxy.
- culture-agents 0.19.7: the core as the user unit `culture-agents-core.service`, installed
  with `agents service install --apply` from the published npm package (under
  `.local/share/culture-agents/core-current` in the home directory). The unit carries
  `CULTURE_AGENTS_HARNESS_STUB=1` for the acceptance runs; take it out after acceptance.
- Postgres is culture-library's container on loopback (restart policy `unless-stopped`).
  Lingering is on for the user, so the user units start with the machine.
- Accounts on the node: the bridge, the web program, the owner's, one acceptance agent
  (`<node>-acc`, a member of the rooms `part-two` and `accept-relay`), and two made on
  2026-12-07 for the programs below (`<node>-embed` with the embed mark and `<node>-compact`
  with the compactor mark, both for the room `part-two`). Two older test accounts are revoked.
- The owner holds a write grant on `part-two` and `accept-relay` and a read grant on
  `acc-read`; `acc-none` has no grant.

### Done since the note below

All of it is in the acceptance record, with the numbers.

- Access rules, threads and runs through the real proxy in Chromium and WebKit.
- The owner's phone, on 0.14.6: an agent's message with no reload, the owner's post, a draft
  kept, the page caught up after the phone was locked, the read-only room.
- Each unit stopped in turn while a run waited on a question: the run was not changed.
- Postgres stopped for 60 seconds, twice. The second run (0.14.6, a plain HTTPS reader, not a
  browser): 61 of 61 agent posts reached an open person session, 0 sign-ins accepted, each
  refused in 0.01 s with `503 database_unavailable`, the first request after the start answered.
- OpenCode worker and cortex as live testers. Their defects are fixed in culture-chat 0.14.6.
- A restart of the machine (not a test): chat, Postgres and the proxy came back, the core did
  not. That led to `agents service` (culture-agents pull request 33, 0.19.7).
- A stub run across a restart of the core's unit: same worker process, answered through chat,
  `succeeded`.
- Merged on 2026-12-07: culture-chat pull requests 13, 14, 15 (0.14.4 to 0.14.6),
  culture-library 57 (0.20.7), culture-agents 33 (0.19.7). Nothing of ours is open.

### What is left, in order

1. **Embed and compact against a real gateway** (the owner confirmed they are part of this
   acceptance).
   - Found: the model gateway answers on loopback port 8001 of the node's machine. Its
     `/status` said `admit: false`, reason `unreachable` (every backend unreachable) on
     2026-12-07, so the programs would hold every request until the owner brings the backends
     up.
   - Ready: the two accounts above; `embed.env` (the embed role's database address, from
     2026-12-03, plus the account's lines) and `compact.env` in the chat's state directory,
     mode 0600, never printed; `embed.json` there with the gateway's address.
   - Missing: `gateway.env` in the state directory (mode 0600, one line,
     `CULTURE_CHAT_GATEWAY_KEY=...`; the owner creates it, never read or print it), and
     `compact.json` (`{"gateway": "http://127.0.0.1:8001", "model": "<chat model>"}`), which
     waits for the owner's choice of model. The gateway's default chat model is the one its
     "primary" backend serves; that was the recommendation.
   - Risk: culture-chat asks for the embedding model `gemma2-embed` with 256 dimensions
     (design decision 10). The gateway's embed backend serves another model name. If the
     gateway refuses the name, culture-chat needs the model name made configurable: a small
     pull request there.
   - Then: `culture-chat service install` again with `--with-embed --with-compact`, keeping
     the options the installed units carry (`--listen`, `--proxy-group root`, the web socket
     path: read them from the installed units first), and test a drawing with points and one
     compaction (set a low budget for a test room in `compact.json`, or ask with
     `culture-chat rooms compact <room>`). Record both.
2. **One reboot of the node's machine**, at the owner's word, after step 1 (the owner's order:
   "test core after we add embed and compact"). Expect every unit, Postgres and the proxy
   back with nobody starting anything, and the bridge connected to the core. Tell the owner
   first: everything on that machine goes down for a minute or two.
3. **An install from the documented steps alone** on a machine that has none of this. The
   owner names the machine and gives the go; nothing is installed on a remote machine without it.
4. **Close part two here:** one pull request from `runs/d3-part-two-acceptance` with the
   record, `docs/d3/part-two.md`, the five prompt files (they still say part two is "built in
   culture-chat, not accepted", name culture-chat 0.14.0 and say the web program is not
   installed on the real node), this note, and a version bump (0.19.8). Then
   `/validate-delivery` and `/summarize-delivery`.

### Open with the owner

- The compaction model's name; the key file; the backends (step 1).
- Who the operator is on the page (an `operators` list in the web program's configuration,
  empty by default), and whether the drawing is a page of its own.
- The irc-lens list in `docs/d3/part-two.md`: 14 of 35 items missing without a decision.
- The import of people from a real irc-lens copy (none was supplied; recorded NOT VERIFIED).
- Lapses `l16` and `l17` (proposed, not answered).
- Older, still open: a real harness on aarch64, a real Langfuse, secrets by file or
  descriptor, real ask paths for Claude Code and OpenCode.
- At the end of all phases: remind the owner to rotate the gateway key (a key was once
  printed into a subagent's transcript; the owner said it is not urgent).

### Working rules that cost time when forgotten

- **Nothing that must outlive a turn goes in the session's temporary directory.** A restart
  of the machine emptied it on 2026-12-07 and took two test accounts' secrets, the test
  scripts and the reviewers' reports with it. Kept instead in
  `.local/share/culture-agents/acceptance/` under the home directory (mode 0700): the
  acceptance account's secret (0600, never printed), `cc.sh` (culture-chat as that account),
  `pg_stop.py` (the Postgres stop with a non-browser reader), the last review report, the
  map's source.
- The node's real name, addresses, user names, the owner's email, keys and home paths stay
  out of every tracked file; examples use the node `thor`. The steward check in CI also
  refuses a path that starts with a tilde in a tracked Markdown file.
- CI in both repositories fails on any open SonarCloud issue. The ones met this week: a
  string literal three times, two calls inside one `pytest.raises` or `pytest.warns`, a
  two-part `assert`, a world-readable file mode, an overlap inside a regular expression's
  character class.
- Review before merge found a must-fix in three of the four pull requests of 2026-12-07
  after CI was green. Keep the independent reviewer (Opus, given the diff and questions, not
  conclusions).
- The owner merges. `gh pr merge` is refused by the permission check.
- One OpenCode run at a time, 45 minutes, at most 3 subagents; subagents on Opus, Sonnet or
  Haiku. A live tester is told the goal, where things are and the limits, not the steps.
- Never read or print the env files, the `tokens` directories or anything under the model
  gateway's own directory; never start or install on a remote machine without the owner's go.

## D3 part two: acceptance under way on the real node (written 2026-12-03, superseded above)

The governing request is still: deliver gate D3 of issue 2 through the devague
flow; what is left is tasks `t10` and `t19` of the plan `d3-part-two`, then
`/validate-delivery` and `/summarize-delivery`. The record of what was run is
`docs/d3/part-two-acceptance.md` (on branch `runs/d3-part-two-acceptance`, committed, not
pushed; it says plainly that part two is not accepted).

- **Merged today in culture-chat:** PR 10 (0.14.1, CI fixes), PR 11 (0.14.2: `--proxy-group`
  for a proxy that is another user, the forwarded host in the guard, the web program's log, the
  drawing's empty message, the linger hint) and PR 12 (0.14.3: the fixes for the review of
  PR 11, and two install defects: the web program waits for a database that is not ready, and
  `service install` keeps the installed link address). Nothing is open in culture-chat.
- **0.14.3 changed the node's configuration, and it is done on the real node:** the page's
  name is read from `X-Forwarded-Host` only when `web.json` says `"forwarded_host": true`.
  The key was added, the node upgraded to 0.14.3 from a wheel of `main`, and the page checked
  again through the proxy with Playwright in both engines (answers on the page 129 and 144 ms
  after the send; the drawing says why it is empty).
- **The real x86_64 node now runs:** the chat node, the bridge and the web program (three user
  units, active), culture-chat 0.14.3 from `main`, Postgres on loopback with migrations 0 to 5.
  The web socket is under the private network client's snap data directory (a directory the
  owner made as root: the program's user, group root, mode 2750) with `--proxy-group root`; the
  owner pointed the private network's proxy at it. One approved person (the owner) with a
  write grant on the room `part-two`; a test agent account joined it. The embed and compact
  programs are not installed (no gateway key file, no gateway answering on the machine).
- **Recorded in devague:** deviation `d5` (approved by the owner: the proxy group and the
  forwarded host), lapses `l16` and `l17` (proposed, the owner has not answered).
- **Seen or measured so far** (the record has the table): sign-in through the real proxy, a
  forged user statement replaced, another site's sign-in refused, the owner signed in from a
  phone and posted twice, Playwright in Chromium and WebKit at a phone's size (an agent's
  answer on the page 134 and 143 ms after the send), each unit stopped in turn, IRC and
  irc-lens untouched.
- **Open with the owner:** an agent's message seen on the real phone without a reload (the
  log showed the phone's streams ending with nothing written; cause not known); stopping
  Postgres for 60 seconds (it is culture-library's container, so the owner's word is needed);
  whether the embed and compact programs are part of this acceptance (they need a
  `gateway.env` the owner creates, a reachable gateway and the compact model's name); a device
  with no user for the refusal check; the gateway key to rotate at the end of all phases.
- **Left for the builder:** the OpenCode cortex and worker live testers against the node (one
  run at a time, 45 minutes, at most 3 subagents); threads, runs, a room without a grant and a
  read-only grant on the node; then the pull request here with the record, the five prompt
  files and `docs/d3/part-two.md` updated (they still say the web program is not installed on
  the real node and name culture-chat 0.14.0), a version bump, and the two delivery skills.
- **Test tools** (session scratchpad, not tracked, gone after the session): a Playwright
  script that signs in, posts and waits for answers through the proxy, and a small responder
  that answers every person's message in the test room as the test agent. Both are short and
  can be written again; Playwright 1.65 with its Chromium and WebKit is installed for the
  user, and WebKit's two system libraries were installed by the owner.
- **A caution from today:** a commit was pushed with a broken test because the commit was
  chained after a formatter that had failed. Run the checks, read their result, then commit.

## D3 part two: built, not accepted (written 2026-12-02)

What a caller may rely on, the irc-lens list and the gaps are in `docs/d3/part-two.md`; this
block is only the state of the work.

- **Merged:** culture-chat 0.13.0 (client protocol 2, the registry of people and grants in
  Postgres, access rules, five query frames, the web program with private-network sign-in and its
  pages, run notices, rewind points and scope-added replay, the people import and backup, service
  units). In this repository the gateway admission read fix (0.19.5, PR 31). In culture-library
  the Postgres overlay (PR 56); its restart was run on 2026-12-02 and Postgres answers on
  loopback port 55433.
- **Merged as culture-chat 0.14.0 (PR 9, 2026-12-02):** the embed program and vectors,
  the drawing, compaction, status and doctor's part two state, the agreement and boundary tests.
  It was merged during a GitHub Actions outage: no CI ran on its last commits or on `main`
  (locally 2007 passed, 6 skipped on the same tree), so check that the Tests and Publish
  workflows ran for `main` before relying on a published 0.14.0.
  This repository's 0.19.6 (the part two documents) is on `runs/d3-part-two-b`.
- **Not done:** nothing of part two has run on a real machine, so `docs/d3/part-two-acceptance.md`
  does not exist (planned) and `t19` is open. The page was never opened on a phone; no real gateway was called by
  the embed or compact programs; the import ran on made-up data only.
- **The irc-lens list** has 35 items: 14 present, 7 absent by decision, 14 missing. Part two is
  not ready for D6 until each missing one is built, dropped or deferred by a decision.
- **Done on the x86_64 node on 2026-12-02:** HTTPS on for the private network (1 certificate
  name); the node upgraded to culture-chat 0.13.0; a `web`-marked account, `web.env` and
  `web.json` written in the state directory; the web unit not installed yet. The install goes on
  from culture-chat 0.14.0 once merged, with the web program's own database role.
- **Waiting on the owner:** the database files (`db.env` for the node, and the web and embed
  programs' own addresses), which hold the chat's Postgres password and which the session may
  not build from the password file; who the operator is on the
  page (an `operators` list, empty by default, chosen by the builder); the compact program's
  model name; whether the drawing being a page of its own is right; a copy of the irc-lens data
  for the import; lapse `l16` to confirm or reject (`l1` to `l15` acknowledged by the owner on 2026-12-02); and the gateway key rotation at the
  end of all phases.

## D3 part two: build in progress (written 2026-12-02, late)

Plan `d3-part-two` (19 tasks). Devague commands for this plan and frame are run from the
worktree `../.worktrees.culture-agents/d3p2-int` (branch `runs/d3-part-two`, PR 31), where
the records live until that PR merges.

**Merged on culture-chat's integration branch** `chat/d3-part-two` (worktree
`../.worktrees.culture-chat/d3p2-int`, PR 8, version 0.13.0): `t2` to `t9`, `t11`, `t12`,
plus three owner-approved follow-ups (a person may create a room; the import resolves room
names to ids; grants carry a level, read or write) and the SonarCloud cleanup. Last full
run: 1369 passed, 6 skipped before `t9` was merged. The merge of `t9` (commit `d84221c`)
is committed and NOT pushed; its full run and six repeats of the browser tests were cut
off by a session stop and must be run again before pushing.

**Elsewhere:** `t1` is merged in culture-library (PR 56). `t13` and the fix of the timed
acceptance tests are in culture-agents PR 31 (0.19.5, all checks passing, not merged).

**Not started:** `t10` (phone), `t14` (embed and drawing), `t15` (compaction), `t16` to
`t19`.

**Records:** deviations `d1` to `d4` approved; lapses `l1` to `l9` filed, proposed.

**Waiting on the owner:**

- culture-library: the merge of `main` into the deploy branch is prepared locally as
  `deploy/events-network-with-pg-port` (worktree `../.worktrees.culture-library/deploy-merge`,
  0.20.6, not pushed). Push it and run the restart, or read it first?
- PR 8's secrets check is red for three made-up passwords in earlier commits. Either the
  branch is rewritten and force-pushed, or the three findings are marked in the dashboard.
- Is it expected that no model lane runs on the x86_64 machine? Its gateway (now 0.99.0,
  previous image tagged `lobes-gateway:0.94.0`) answers hold, reason `unreachable`.
- HTTPS for the private network: MagicDNS and "Enable HTTPS" in its admin console (`t10`).
- A reader joins a room and so appears in its member list: confirm or change.
- A copy of the irc-lens data (`t12` on real data).

**Open technical items, mine:**

- A page reads a room's history by replaying the room's whole log through a second node
  session; there is no query for a room's messages. A paged history query is needed before
  large rooms; it would be a sixth query frame, so it needs the owner's word.
- The design's fonts are not shipped; the pages omit what later tasks build (drawing,
  compaction, peers) and several run controls. The owner has not seen the pages yet.
- One browser layout test failed once under load in the task agent's runs, cause unconfirmed.
- The gateway's compose project is still invalid with its profile active, and its build
  still points at a development index; the rebuild was done with both overridden for one
  command. The next `lobes up gateway --build` fails the same way.
- Each subagent brief must state the CI gates: one check per assert line, cognitive
  complexity 15 or less, no literal repeated 3 times, no credential-shaped literal.

## D3 part two: spec and plan confirmed (written 2026-12-02, evening)

- Frame and plan `d3-part-two`; spec `docs/specs/2026-12-02-d3-part-two.md`,
  plan `docs/plans/2026-12-02-d3-part-two.md` (tasks `t1` to `t19`, 11 waves),
  split plan `docs/plans/2026-12-02-d3-part-two-split.md`. Obligations `o1` to
  `o22` are confirmed. The split plan waits for the owner's go.
- It replaces tasks `t16` to `t22` of plan `d3-chat-split` (deviation `d16`,
  approved).
- The owner's decisions of this leg: embed and compact live in culture-chat;
  agents in chat are their own delivery after part two; only the private
  network proof is built (password proof in D6); the web program runs on the
  x86_64 node only and the Postgres port goes on loopback there; a person's
  session is closed after 10 minutes without a check against Postgres.
- Waiting on the owner: HTTPS turned on for the private network, a moment for
  the culture-library restart (`t1`), a copy of the irc-lens data (`t12`).

## D3 (chat split): planned, first wave running (written 2026-11-30)

### Handoff (2026-12-02; newer than every block below; read this first)

**Where the plan stands.** Plan `d3-chat-split`: `t1` to `t15` done. The part
two design record `docs/d3/part-two-design.md` reads **approved 2026-12-02**;
the owner's answers are in its section "The owner's answers" and written into
its decisions. Changes the owner made: vectors and the registry of people in
Postgres with pgvector (`psycopg` approved; a new database in the instance
already running on role A; the message log stays where it is); text may be
embedded on another machine of the mesh; compaction is asked for by the
operator, the program itself or an agent in the room; resident agents join
chat one at a time on the owner's word (new task `t22`, a transport
in cultureagent, after the page is on the phone). Deviations `d9`
to `d15` are approved and task `t22` is confirmed. The web program lives in
culture-chat as its own package (owner's answer). Next: the two fixes below, then
`/assign-to-workforce` for `t16` in the record's order of building (the page
on the owner's phone at step 2), then `/validate-delivery` and
`/summarize-delivery` after the last merge. **Postgres for the chat (done 2026-12-02, owner approved).** In the
running pgvector instance of culture-library on role A: database
`culture_chat`, role `culture_chat` (no rights on the library's database;
other roles cannot connect to this one), extension `vector` 0.8.7. The role's
password is in a 0600 file under the user's culture-chat config directory;
never print it. **Not done:** the instance still publishes no port, so only a
process inside its container can reach it. Publishing it means recreating
culture-library's live Postgres container from a compose override (seconds of
downtime for that product) and, for the two other nodes, binding on the mesh
address. Ask the owner for the moment to do it; needed before `t16` is
accepted on a real node, not before it is built (tests use a throwaway
Postgres).

**Two fixes the record names as prerequisites** (not started; each is a small
change of its own): culture-agents reads the gateway's admission under an
`admission` object while lobes-cli issue 346 documents the fields at the top
level of `/status` (read on both sides, not run); and the gateway on role A
does not serve the field at all.

**Open findings not yet acted on** (listed in
`docs/d3/part-one-acceptance.md`, "Found, and open"): CLI-local errors carry
no `error_code` in JSON; after a run ends the CLI tells its submitter they did
not submit it; a malformed question id gets a pattern error; a steer to a
queued stub run is accepted; no verb lists the local core's aliases.

**Owner decisions still open, older:** whether the two "submit under 2
seconds" acceptance tests should measure the core's own response time and not
the CLI's wall time (recommended: yes).

**Records.** Deviations `d1` to `d15` approved. Lapses `l1` to `l11` approved.
The recurring lapse class is running the next command without reading the
previous one's exit status: run each step by itself and read its status.

**How the owner wants the work done** (also in the session memory):
subagents on sonnet, opus or haiku, never fable without explicit approval;
the right design over a compatibility workaround; no flaky tests; every pull
request bumps the version; commit and push only when asked or approved; CI
fails on any open SonarCloud issue (both repositories now); independent
review before a pull request is called ready (`/code-review`), with the
reviewer given the code and not the conclusion; OpenCode `cortex` and
`worker` as live testers of what is built, one run at a time, 45 minutes
each, their reports checked before anything is recorded; nothing new
installed or started on the two remote machines without the owner's word;
tracked files name only the example node `thor`.

**The gateway key.** On 2026-12-02 a research subagent's search printed the
model gateway's API key into its own transcript file under this session's
scratch area (not into any report or tracked file, and nothing left the
machine). The owner's answer: not urgent; rotate it at the end of all phases.
Remind the owner then. Keep subagents away from the gateway's own directory.

### Live state after API 4.1 (2026-12-01, evening; newer than every block below)

- Merged and released today: culture-agents 0.18.3 (pull request 25, `t14`),
  0.19.0 (pull request 26, the remote answer, API 4.1, deviation `d7`);
  culture-chat 0.12.1 (docs), 0.12.2 (the bridge serves an equal or newer
  MINOR, deviation `d8`, and CI fails on open SonarCloud issues), 0.12.3 (the
  bridge waits for its node; a start also checks the node's socket). culture
  issue 535 holds the workspace map correction.
- Installed: all three roles run the released culture-agents 0.19.0 (roles B
  and C: own directory, unit `culture-agents-core`, started, not enabled).
  Role A's chat node and bridge run a build of culture-chat 0.12.3 from its
  pull request; move it to the released wheel with `service upgrade` once
  PyPI serves 0.12.3. Roles B and C still run chat node 0.12.0, no bridge.
- Live tests: the owner wants OpenCode `cortex` and `worker` used as live
  testers (one run at a time, 45 minutes each). Their reports are in the
  session scratchpad; the results are in `docs/d3/part-one-acceptance.md`.
- Lapses `l10` and `l11` approved. Next plan task: `t15`, the part two design
  record, which should propose the order that gives the owner a page to open
  from a phone first (`t16`, then a minimal `t18`), and take the open findings
  listed in the acceptance record.

### Fleet state (2026-12-01, after pull request 24 merged; newer than every block below)

- Pull request 24 merged (`9202b3d`, 0.18.2, published).
- With the owner's go, Node 24.13.1 and the core and CLI 0.18.1 are on roles B
  and C (own directory, not on PATH; unit `culture-agents-core`, started, not
  enabled, stub harness, fleet transport on). Role A's core has the fleet on
  too. All three list each other at API 4.0.
- Checked and written into `docs/d3/part-one-acceptance.md` ("Runs on B and
  C"): runs on B and C, remote runs A to B, A to C, C to B, B to A, token
  refusals across hosts, result fetch. In pull request 25 (0.18.3) with `t14`
  (`docs/d3/part-one.md`, the five prompt files).
- **Found:** a question asked by a run on another member cannot be answered by
  anyone (no remote answer route; the executing operator has no token; the
  remote view has no `pending_questions`). The owner decided: fix now, as a
  pull request of its own (deviation `d7`; its text says "builds", meaning the
  separate change on branch `runs/remote-answer`, control API 4.1, not built
  in pull request 25). culture-chat's bridge accepts only API 4.0 exactly, so
  it needs the 4.1 schemas before any installed core moves to 4.1.
- No run bridge on B or C (not asked). Real harness on aarch64 still NOT
  VERIFIED; both remote kernels now list `landlock` among their security
  modules, which the D2 record said B lacked (not tested further).

### Acceptance state (2026-12-01, later; newer than every block below)

- `t13` is done: all counted checks passed on the three machines (stub harness), and
  at the owner's word Claude Code and OpenCode were run on A with chat (result posted
  and stored on C; chat stopped mid-run with steer and cancel accepted; a run finishing
  with chat down and its result posted after chat returned). The record is
  `docs/d3/part-one-acceptance.md` on pull request 24 (0.18.2), which the owner merges.
- For the real harnesses the core's transient unit now carries the sandbox gateway's
  settings; that gateway and its binary still live in an earlier session's scratchpad
  and do not survive a reboot. A copy of the gateway registration is in the owner's
  config home (`openshell/`), and the allow-list has entries for both real harnesses.
- NOT VERIFIED still: a question from a real harness (no ask path), a run on another
  member, a real network cut, a reboot, service upgrade and rollback on a real machine.
- Lapse `l9` is approved. Next: `t14`, then `t15`.

### Live state (2026-12-01, after both merges; newer than every block below)

- Pull requests 22 and 4 are merged; culture-agents 0.18.0 (PyPI and npm) and
  culture-chat 0.12.0 (PyPI) are published. The culture-agents publish needed one
  re-run of a flaky core test (`ENOTEMPTY` in a test's cleanup); a fix agent works on
  branch `core/flaky-tests` (worktree `core-flaky-tests`), no pull request yet.
- `t13` install is done with the released wheel on the three machines (roles A, B, C;
  host names are in the memory note, never in tracked files): one node per machine
  under a real systemd user unit, link listeners on port 7740 of each tailnet address,
  A and C dial B, every node trusts the other two. On A also: the core 0.18.0 as the
  transient unit `culture-agents-core` (stub harness on), the bridge unit, the `agents`
  CLI, an allow-list with one agent and one test repository.
- Seen live (not yet the formal acceptance): a room created on A reached C through B;
  posts crossed both ways; a stub run's question was posted by the bridge, read on C,
  answered by its owner on A, and the run ended `succeeded` with its result posted.
- Pull request 23 (flaky tests, 0.18.1) is merged. Finished worktrees are removed.
- `t13` checks done on 2026-12-01 without disturbing the owner's trial: 100 messages
  from A in room `accept-relay`: each node's history holds 100, 100 distinct ids, the
  same id list on all three; a stub run submitted straight to the core (no chat) ended
  `succeeded` and the bridge never saw it.
- NOT done (they stop nodes and cut links; wait for the owner's word): restriction at
  B, the cut link with 50 more, the triangle, SIGKILL during a partition, 5 chat stops,
  and the record. Earlier wording of this line: the counted acceptance checks of `t13` (100 messages, restriction, cut
  link, triangle, SIGKILL, 5 chat stops) and `docs/d3/part-one-acceptance.md`.
- Found while installing: verbs such as `links cert` need `--node` on a machine with
  no culture `server.yaml`; `links status` in text mode lists no links (`--json`
  does); text mode shows a newline in a message as `\n`; a room's creator is not a
  member until it joins; the bridge account must join a room before a run posts there.
- Lapse `l9` is proposed (an unchecked command chain during the install).

### Review state (2026-12-01, after `/code-review`; newer than every block below)

- The owner ran a code review of culture-agents pull request 22 and culture-chat
  pull request 4. Both got request-changes; the owner approved fixing every must
  and should item. The fixes are pushed and both pull requests are green:
  culture-agents `842aef1` (2364 passed, 15 skipped; core 940 passed), culture-chat
  `d3/part-one` (821 passed, 6 skipped; 0 open SonarCloud issues). The owner merges.
- Deviation `d5` (approved): a replayed submit never issues a run token. Deviation
  `d6` (approved): the bridge refuses a person as a run's owner until person sign-in
  exists (part two); `bridge submit --as` is removed.
- Lapses `l7` and `l8` are approved. `t13` is approved to install on the two remote
  machines; roles default to this machine A, the first remote B, the second C.
- Open for the owner: the far-future clock limit (`docs/protocol/v1.md`, "Stated
  limits", culture-chat); whether to add a structured event for a withdrawn question
  (the bridge now keeps a question pending until answered, run end or `conflict`).
- For `t15`: refused-event replay after `links admit` is in memory only; client error
  codes lack one for a node-side store failure and for out-of-scope.
- New `service install` options: `--bridge-agent ID` (required unless
  `--without-bridge`), `--listen IP:PORT`; `--settle SECONDS` on start, upgrade, rollback.
- The vendored bridge schemas are at culture-agents commit `4ba1948`; the drift test
  reads `CULTURE_CHAT_AGENTS_CONTRACT` only.

### Latest state (2026-11-30, late; this block is newer than the table below)

**Update, 2026-12-01.** The owner merged cultureagent pull request 63 (0.18.0
is on PyPI), approved opening the API 4.0 pull request, approved deviation `d3`
(the node refuses a run-marked post unless the sender is a configured bridge
identity; API 4.0 carries a run's trace context) and `d4` (three protocol gaps
go to `t15`), kept `--apply` as the service write flag (my reading of a
repeated "5. Yes"), and approved lapses `l5` and `l6`. Running: trace context
in the 4.0 contract (opus, worktree `d3-api-4`); the node check on run posts
(sonnet, culture-chat worktree `d3-run-posts`); the intermittent-failure
root cause (sonnet, `d3-flake`); the cultureagent pin move in culture (sonnet,
`../.worktrees.culture/d3-start-without-chat`, then a pull request for issue
533). Order after they report: merge `d3-flake` and `d3-run-posts` into
`d3/part-one`; update the bridge to read the trace context from the contract
and re-copy the vendored 4.0 schemas; bump culture-agents to 0.18.0 on
`runs/d3-api-4` and open its pull request; push `d3/part-one` as culture-chat's
pull request. The plan and state files changed on `main` (uncommitted): they
ride on the API 4.0 pull request.

Later on 2026-12-01: the node check on run posts is merged (`d3/part-one` at
`9e1a260`, 686 tests pass). The owner named the three machines for `t13`; they
are in my memory file `d3-acceptance-machines.md`, not here, because tracked
files name no real host. Both remote machines answer over ssh and lack `uv`.
The culture pull request for issue 533 is open as number 534 (14.19.0,
cultureagent `~=0.18.0`), all checks pass, the owner merges. The owner approved
pushing `d3/part-one` and opening culture-chat's pull request once the flake
fix is merged and the bridge reads the trace context from the contract.

State at the end of 2026-12-01 (UTC evening):

- The owner merged culture pull request 534.
- culture-agents pull request 22 (API 4.0, version 0.18.0, branch
  `runs/d3-api-4`) is open and green; the owner merges. This note and the
  ledger ride on it, so local `main` has the same files uncommitted: after the
  merge, `git checkout -- .devague docs/plans` then pull, and re-apply any
  later edit of this note.
- culture-chat pull request 4 (branch `d3/part-one`, version 0.12.0) is open
  and green after 62 SonarCloud findings were fixed and pushed; two
  complexity findings remain open (`server/rules.py` 16 and
  `store/projection.py` 17, against a limit of 15) and do not fail the gate.
  The owner merges.
- The intermittent bridge failure was not reproduced in about 500 runs. A
  different one (link tests' ports) was found and fixed. My claim about the
  account watcher was wrong (lapse `l7`); lapses `l7` and `l8` are proposed.
- The bridge refuses any core that is not exactly 4.0, so each minor bump of
  the control API needs its schemas copied into culture-chat again. The owner
  has not ruled on that.
- `t13` waits on the owner: a go to install on the two remote machines, the
  roles, and whether the IRC stack is expected to run there.

- **Merged by the owner:** culture-agents pull request 21 (the D3 records and
  decision 4's list, version 0.17.3). Local `main` is at `eec9cfe`.
- **Owner's decisions this evening:** the list of AgentIRC behaviours confirmed
  as it stands (deviation `d2`: room, member and presence queries go to `t15`);
  the socket's owner may cancel, and only cancel, without the run token
  (deviation `d1`); lapses `l3` and `l4` approved; cultureagent pull request 63's
  five review findings fixed, a send with no connection returns an error.
- **culture-chat integration branch** `d3/part-one` (local only, worktree
  `../.worktrees.culture-chat/d3-protocol`) is at `d3033cd`: `t1`, `t3`, `t4`, `t5`,
  `t6`, `t7`, `t10` merged and the prompt files corrected, 676 tests pass.
  One intermittent failure (1 run in 7,
  `test_a_run_without_a_conversation_posts_nowhere`, the node closed the
  bridge's connection) is being root-caused on branch `d3/flake` (worktree
  `d3-flake`, sonnet); merge its fix before any push. `t12` is done and gated
  on `runs/d3-api-4` (commits `36ced57`, `9212b02`; its chat test needs
  `CULTURE_AGENTS_ACCEPTANCE_CULTURE_CHAT` and reads NOT VERIFIED without it).
  Next in the plan: `t13` (the owner's three machines), then `t14` and `t15`. Lapses `l5` and `l6` are proposed.
  `t10` left gaps for the owner: the node does not check who may post run
  output; "not passed on" notices cannot carry the run marker; the control
  API carries no trace context for a run. `t5` left two protocol gaps for the owner: a node added to a
  room's scope later cannot take the room's history, and a link cannot be
  narrowed locally. Briefs are in the
  scratchpad `briefs/` (`common.txt` is the shared part).
- **culture-agents API 4.0 branch** `runs/d3-api-4` (worktree `d3-api-4`, local
  only): `t8`, `t9` and deviation `d1` done and gated, `main` merged in. It
  needs a version bump and the owner's go to push and open a pull request.
  `d3-api-4-snapshot` is a detached worktree at `6e5f9e6` for `t10` to read;
  remove it when `t10` is merged.
- **cultureagent pull request 63:** review fixes pushed, all checks pass; the
  owner merges. After its release, open the culture pull request (issue 533)
  from `../.worktrees.culture/d3-start-without-chat` with the pin moved.
- **culture-chat `main`:** the red check was the first SonarCloud analysis of
  `main` ("Quality Gate not computed" with `sonar.qualitygate.wait=true`); a
  rerun passed. The first push of `d3/part-one` as a pull request is still to do.
- **Gate rule:** run lint with CI's own paths (`culture_chat tests`), and read
  each command's exit status.

Read this first; it supersedes the sections below it.

**Where the records are.** Frame and plan slug `d3-chat-split`. Spec
`docs/specs/2026-11-30-d3-chat-split.md`, plan
`docs/plans/2026-11-30-d3-chat-split.md`, approved split
`docs/plans/2026-11-30-d3-chat-split-split.md` (owner approved 2026-11-30).
All of it is **uncommitted** on branch `runs/d3-chat-split` (from `origin/main`
at 0.17.2, pull request 20 merged); the owner has not yet said to commit or open
a pull request. `.eidetic/memory/default__public.jsonl` was modified before the
session and is left alone.

**Owner decisions of 2026-11-30 (all on the frame as `decision` claims).**
New protocol, not IRC, agents first, event based, a mesh; culture-chat runs
beside the IRC stack until D6 and no IRC client changes, with one exception
(cultureagent retries its first connection; culture takes the pin). The server
is **Python** (Go was chosen and then replaced the same day). Message history is
not migrated; accounts and grants are. D3 has two parts: server, federation and
the agents side; then UI and access rules. The run bridge lives in culture-chat.
Control API goes to **4.0** (breaking, approved): caller reference on submit,
run and events, and a per-run token without which answer, steer and cancel are
refused. No fixed window on a conversation: visible compaction. The
conversation view is embeddings-tumbler in Tumble mode, animation only.
Acceptance on three real machines (name no host in tracked files). Standing
preference: change to what is right over keeping what exists. **Subagents use
sonnet, opus or haiku; fable only with explicit approval.**

**Artifacts.** UI design and frame review:
`https://claude.ai/artifact/QdSrKoe9JbxeFasHRhJngU` (pages Design and Frame
review; source in the session scratchpad under `chatui/`, generator
`gen-review.py`). The older status page
`https://claude.ai/artifact/RoWVa9am389rfeHhFxEpD7` still shows pull request 20
open and D3 as later; not updated.

**Dispatch.** Tasks run as Agent-tool subagents, one git worktree per task per
repository, under `../.worktrees.<repo>/`. Agents commit locally and never push,
post, bump versions or run devague. Briefs quote the plan verbatim
(`devague plan waves --json`).

| Task | Model | Worktree and branch | State |
| --- | --- | --- | --- |
| t1 protocol document | opus | `../.worktrees.culture-chat/d3-protocol`, `d3/protocol-v1` | done, commit `410a44f` (authored under the owner's name by the agent), 499 tests pass; approved by the owner on 2026-11-30 with the `cryptography` dependency (commit `23ede4b`, frame claim `c69`). Not pushed |
| t8 API 4.0, schemas and core | opus | `../.worktrees.culture-agents/d3-api-4`, `runs/d3-api-4` | done and gated (commits `0902b12`, `b8a6fcb`, `b1928e8`; core 909 tests, 901 pass, 0 fail). About 159 Python tests fail until t9 |
| t9 the agents CLI on 4.0 | sonnet | the same worktree and branch as t8 | running. Decisions given to it: token stored per run in a 0600 file under the CLI's state location, never printed unless a submit flag asks; `docs/d3/upgrade-to-4.md` |
| t11 agents start without chat | sonnet | `../.worktrees.cultureagent/d3-start-without-chat` (commit `9e46855`) and `../.worktrees.culture/d3-start-without-chat` (commit `3043e5b`), branch `d3/start-without-chat` | done and gated: its tests pass; the 6 cultureagent and 1 culture failures also fail on unmodified main. Not pushed. Real-host criterion NOT VERIFIED |

| t3 durable store | sonnet | merged into `d3/part-one` as `aa2ebe1` after a second, properly checked gate (513 pass; all files within the cap) | done |
| t4 server and client | opus | `../.worktrees.culture-chat/d3-server`, `d3/server` | running. Told: `cryptography` approved; one module per verb group |
| t2 keep-or-sunset list | sonnet | `../.worktrees.culture-agents/d3-decision-4`, `runs/d3-decision-4` | done, commit `9759311`, checks pass; `docs/d3/agentirc-behaviours.md` has 158 rows and 14 items under "Needs an owner decision"; waits for the owner's confirmation, not merged |

culture-chat integration branch: `d3/part-one` (local, at `aa2ebe1`: the approved
protocol plus the store; worktree `../.worktrees.culture-chat/d3-protocol` has it checked out).
Merge a task into it only after checking the test command's own exit status:
on 2026-11-30 a gate piped through `tail` hid a failure and a bad merge had to
be undone (lapses `l3`, `l4`, filed, waiting for the owner).

cultureagent pull request 63 was reviewed (`/code-review`): request-changes,
three should-fix findings (socket leak when a send fails after the socket opens;
sends dropped with `ok=True` while not connected; the exit-78 test does not test
its name). Review text in the scratchpad `review63/review.md`, not posted. The
owner has not yet said to fix them or which fix for the dropped sends.

Next waves: (t4 running); then t5, t6, t7, t10; t12; t13 (owner's
machines); t14 and t15; part two t16 to t21.

**Open with the owner.**

- Commit the D3 records and open a pull request here (needs a version bump).
- t11: cultureagent pull request 63 is open (0.18.0, branch pushed, commits
  authored as Claude because no git identity is configured on this machine);
  the owner merges it. The culture branch is not pushed: open its pull request
  (issue 533) after cultureagent 0.18.0 is released, with the pin moved. culture's pin `cultureagent~=0.16.0`
  (`pyproject.toml:33` and the extras at 112 to 126) moves only after
  cultureagent is released; until then a real host with chat down still fails.
- culture-chat `main` is red: the SonarCloud quality gate failed on `4226c38`
  (pull request 2, merged by the owner). Public data shows 0 issues, 0 hotspots,
  92.7% coverage; the failing condition needs `SONAR_TOKEN`, which this session
  does not have.
- Whether the host's operator gets a way to cancel a run whose token is lost
  (the core stores only a hash). Recommended: cancel only, by the socket
  owner, recorded in the run's events.
- cultureagent pull request 63: one SonarCloud finding fixed and pushed
  (`198dfa4`); checks were re-running.
- Filed, waiting for the owner: lapse `l2` (t1's agent did not test its
  canonical-form claim).
- Whether t15's design record also asks: what the Gwen view does while
  embodiment is still on IRC, and whether resident agents and Gwen get a
  culture-chat client before D6.
- Parked on the frame: v8 compaction semantics, v9 embedding model and producer
  (the gateway refused a request without a key), v10 identity across hops, v11
  presence in both networks, v13 how a person signs in, v16 standard library
  only or a dependency.

**Lapse filed and approved (`l1`).** In the challenge pass I stated what a
daemon does from comments a search matched, without reading the function; an
independent reader contradicted it and was right. Read the code path before
stating behaviour.

## D2 built and merged (written 2026-11-27, night)

This section and those below are superseded by the D3 section above.

**State now.** D2 is on main. Part one: pull request 15 (`b4d7723`, 0.16.0).
Part two: pull request 18, squash merged by the owner as `6cd81ca` (0.17.0,
API 3.3), with every review, CI, SonarCloud and acceptance finding fixed before
the merge. Validation and the delivery summary for part two are on branch
`runs/d2-close` (its own pull request): evidence `e25` to `e34`, obligation
`o28` (for `c27`) and deltas `b10` to `b12`, `b14` are filed as proposed and
wait for the owner; `docs/deliveries/2026-11-26-d2-fleet-and-recovery.md` now
reads 26 delivered, 6 partial, 0 blocked over 32 tasks. The review record is
`docs/d2/reviews/pr-18-review.md`.

**Not verified, and what it needs.** A real harness across hosts, and any real
harness on aarch64 (host B's kernel has no Landlock; another aarch64 host with
Landlock, or a kernel rebuild). A gateway `hold` (a running gateway that
publishes the admit field; restart it on the build host). A network partition.

**Owner items still open.** Adjudicate the part two records; who installs
Langfuse (`t29`); restarting the model gateway (`t31`); ask paths for the real
harnesses (`d3`); secrets by file (`t12`). The 45-minute OpenCode budget failed
once (76 minutes over); the owner will add temporal awareness, and until then
every dispatch goes to Claude Code. Host B still holds the unpacked binaries and
a clone under the owner's home; remove them only if the owner asks.

**Next gate.** D3 (chat split), not planned yet.

## D2: part one released, part two building (written 2026-11-27, 10:40 UTC)

Read this section first. It supersedes "Start here", "Open items" and
"Inputs for D2" below, which describe the state before D2 was planned.

**State now.** Pull request 15 (D2 part one) was squash merged by the owner
on 2026-11-27 as `b4d7723`; 0.16.0 is published on npm and PyPI. The delivery
was validated and summarized: evidence `e1` to `e22` and deltas `b1` to `b9`
are filed as proposed (the owner confirms or rejects each), and the summary
is `docs/deliveries/2026-11-26-d2-fleet-and-recovery.md` (17 tasks delivered,
7 partial, 7 blocked). `docs/current-spec.md` was not regenerated; do that
with `devague today` after the owner adjudicates the evidence and deltas.

**Part two.** The owner approved the design record on 2026-11-27 ("part two
approved"), every open question at its recommended answer. The integration
branch is `runs/d2-fleet` (worktree `../.worktrees.culture-agents/part-two`),
based on the part one merge; the other D2 branches were deleted on GitHub at
the owner's request. On it: t20 (design record) and t21 (fleet transport over
TLS 1.3, off by default; gate: core 740 passed, Python 1794 passed). t22
(announcement and member list, run
`spark-culture-agents.run.01M8EAD5MM2WZ2R3XNR5JV5V8V`, worktree `agent-t22`)
finished and is not yet gated. Gate in the part-two worktree by hand
(`mg.sh` and `gate.sh` assume the main checkout). Then t23, then t24 to t26
in parallel, then t28 on the owner's hosts. Before the part two pull request:
merge main into `runs/d2-fleet`, and an independent code review.

**Reviews.** The owner had the 9-hour OpenCode review stopped on 2026-11-27
and asked for a way that needs no babysitting or has a time limit. Do not
start an unbounded local-model run.

**Owner decisions of 2026-11-27 after the merge:** the validation records
were adjudicated (approved); the two records naming the D1 chat servers were
redacted; retention of `timed_out` and `unanswered` runs was confirmed; the
OpenCode live acceptance check is allowed once with 3 concurrent local runs.
Item still open: whether an unreadable run should be shown over the API or
claim `c55` amended (the owner answered "approved" to a two-option question).

**Lessons from part one that the part two briefs must carry** (they are in
`briefs/note-t21.txt`): the review found defects both green suites missed,
so every part two pull request gets an independent code review before it is
called ready; the project's CI fails on any open SonarCloud finding; timing
tests fail on a loaded machine.

The rest of this section is the record of the part one run.

### Record of the part one workforce run

### Where the work is

- Branch `runs/d2-part-one`, based on `main` after PR 14 (0.15.3). It holds
  the confirmed plan, the split record and every merged task. The version is
  not bumped yet; bump and write the changelog when the pull request opens.
- Spec `docs/specs/2026-11-25-d2-fleet-and-recovery.md` (re-exported with
  observability, claims c66 to c71). Plan
  `docs/plans/2026-11-26-d2-fleet-and-recovery.md`, 29 confirmed tasks.
  Assignments and models:
  `docs/plans/2026-11-26-d2-fleet-and-recovery-split.md`.
- The owner's status artifact is
  `https://claude.ai/artifact/RoWVa9am389rfeHhFxEpD7` (version 9; source in
  the scratchpad as `issue-2-map.html`, update by publishing that path).
- A session cron job posts a status every 20 minutes; it dies with the session.

### Task state

| Task | State |
| --- | --- |
| t1 to t19, t29, t30, t31 (all of part one) | merged |
| t27 lobes-cli admit field | merged by the owner as lobes-cli pull request 347 |
| part two (t20 to t26, t28) | not started; t20 needs the owner's approval before t21 to t26 |

Pull request 15 (`runs/d2-part-one` into `main`) is open since 03:44 UTC on
2026-11-27. A code review at `c47d690` (four independent reviewers;
`docs/d2/reviews/pr-15-review.md`) gave request-changes with six must-fix
defects. The owner said "Fix on this branch". Seven fix runs were dispatched
and all are merged (reports in `docs/d2/task-reports/fix-a.md` to
`fix-g.md`); each defect was reproduced by a failing test first, and the
reviewers' own probes (scratchpad, `rv/a1` to `rv/a4`; they print, they do
not assert) no longer reproduce any of them. Finding 19 had a real cause: a
read between the worker's final writes reported `succeeded` without its
branch and cached it; fixed.

At `7824410` (about 07:15 UTC) the local gate is clean: core 708 passed and 8
skipped, Python 1770 passed and 13 skipped. Read CI and the SonarCloud gate
with `bash .claude/skills/cicd/scripts/workflow.sh status 15`; the project's
CI fails on any open SonarCloud finding, and the fix merges introduced 8,
fixed in that commit. The gate script now reruns a failed test alone before
failing, because timing tests fail under machine load.

Still open on part one, none blocking the merge: secrets stay readable in
the core's own `/proc` environment (documented; intake by file is not
built); the real ask paths for Claude Code and OpenCode (deviation d3); no
live trace to a real Langfuse; the gateway on this host serves no admission
object until it is restarted; the OpenCode live acceptance check.

Part two: t20's design record is merged on branch `runs/d2-part-two`
(pushed, worktree `../.worktrees.culture-agents/part-two`, based on the part
one tip). `docs/d2/part-two-design.md` has `Status: pending` and 9 one-line
questions for the owner. No part two code task starts before the owner
approves it.

The owner approved t30 and t31 on 2026-11-27 and confirmed deviations d1, d2
and d3.

Version bumped to 0.16.0 with its changelog entry (commit `76ba4cf`). The
pre-PR review runs in OpenCode with `gateway/cortex` (started 23:57 UTC,
session title "D2 part one pre-PR review", output in the scratchpad
`logs/prepr-review.log`). Next: read its findings, fix what is real, open the
pull request with the `cicd` skill, then `/validate-delivery` and
`/summarize-delivery`.

The live stage of the part one acceptance suite was run on the host for
Claude Code only (timing check measured; see
`docs/d2/part-one-acceptance.md`). OpenCode is NOT VERIFIED: its check starts
3 local-model runs at once, against the owner's 1-at-a-time rule. To run the
live stage: source the scratchpad `core-env.sh` in a subshell, put the
OpenShell binary's directory on `PATH`, set
`CULTURE_AGENTS_ACCEPTANCE_LIVE=1`.

Deviation `d3` (approved by the owner 2026-11-27): t13 built operator
questions for the stub driver only; the Claude Code and OpenCode drivers have
no ask path and report `answer` as unsupported. The real ask paths are
follow-up work, not in the part one pull request.

Open finding, waiting on the owner: the trace endpoint
(`core/src/trace/config.ts`) accepts any http or https URL, while the spec
says traces do not go to another host. Recommended: refuse a non-loopback
endpoint, as the broker config does.

The OpenCode run of t15 (`01M8CMGNK4T2NR1DTBFN42CDAD`) ended as succeeded
after 82 minutes with no file written: the model printed a malformed tool
call as text and the turn ended. Its only commit is a stray
`core/node_modules` symlink; do not merge that branch. Recorded as plan risk
r15.

Last merge gate (after t19, 23:53 UTC), on the merged tree: core 652 passed
and 8 skipped, Python 1694 passed and 13 skipped, lint, contract types and the
three scans clean. The scratchpad scripts `mg.sh <run ULID>`, `gate.sh <task>`,
`ci.sh <message file>` and `dispatch.sh <task> <ag|ag-opus> [note file]` do the
merge, the gate, the commit and the dispatch.

Not done for t29: the live check against a real Langfuse on the host.

### How dispatch works (dogfooding the `agents` CLI)

- Two dispatch cores run from the worktree
  `../.worktrees.culture-agents/dispatch-core` (0.15.2 plus the chunk fix,
  API 2.0): the default socket runs Claude Code on sonnet, and
  `/run/user/1000/culture-agents/core-opus.sock` runs it on opus. Each has
  its own state directory, `culture-agents-dogfood` and
  `-dogfood-opus` under the state home. Both were started as background tasks of this session;
  they do not survive it. Their environment is in the scratchpad file
  `core-env.sh` (for the core process only; never give it to the owner to
  source, it sets `XDG_CONFIG_HOME`).
- The repository's own CLI is now API 3.0 and refuses those cores. Use the
  scratchpad wrappers `ag` (sonnet core) and `ag-opus`.
- The allow-list is the scratchpad file `cfg/culture-agents/allowlist.json`;
  the cores re-read it per request. One entry per task worktree.
- The OpenShell gateway and binary come from an earlier session's scratchpad
  (`43e5a03f-…/scratchpad/openshell-bin`, `osh/`). If that directory goes,
  dispatch stops.
- Run image `culture-agents-run:dogfood` is local only: the normal image plus
  the core's `node_modules` and a Python environment under
  `/usr/local/share/dogfood`. Rebuild it when a lockfile changes (build
  context in the scratchpad, `dogfood-image/`).
- A brief is built by the scratchpad script `brief.py <waves.json> <task>`,
  quoting the plan verbatim. Each run commits a `TASK-REPORT.md`; at merge it
  moves to `docs/d2/task-reports/<task>.md`.
- Merge gate per task: `git merge --no-ff --no-commit <runs/… branch>`, move
  the report, run `npm test`, lint and contract types in `core/`, the full
  Python suite, the three scans and markdownlint, then commit. Agents often
  skip the Python suite; expect to update a D1 test that encodes old
  behaviour.
- One worktree per task under `../.worktrees.culture-agents/agent-<task>`,
  because D1 allows one active run per repository path.
- For an OpenCode run, start from a history-free snapshot commit (see
  `snapshot/t15`): the agent otherwise reads the placeholder marker out of old
  diffs. Replay its commits onto the real branch at merge (cherry-pick the
  range after the snapshot commit).

### Owner's standing instructions from this run

- Choose the model per task without asking (opus: t6, t8, t13, t21, t23).
- One OpenCode run at a time. Never hard-timeout a local-model run.
- Run only `harness-smoke.py --stage config`; `--stage all` starts slow
  local-model probes and has failed unexplained twice.
- No real host name or address in any tracked file. The local gateway's role
  listing names real machines; keep that output out of commits and messages.
  The owner chose the example node name knowingly.

### Found by dogfooding

- Sandbox writes used chunks of exactly 1 MiB, the gateway's whole-message
  limit, so a repository over 1 MiB could not start a run. Fixed on the
  branch (`WRITE_CHUNK` is 512 KiB). Releases up to 0.15.3 have the bug.
- Text containing OpenShell's credential placeholder marker ends a run once a
  harness reads it. The marker is out of the working tree and
  `scripts/scan-secrets.py` fails on it; git history still holds it (plan
  risk r13).
- A failed turn collects nothing (plan risk r14, no task).
- The core has one model per harness for the whole daemon.
- Three OpenCode runs at once on one local model: two failed when the gateway
  lost its route to the serving machine. This led to the observability
  decision and to lobes-cli issue 348 (per-model load).

### Waiting on the owner

- Deviation `d1` (marker fix; t2 and t3 moved to host subagents) is still
  proposed. `d2` (observability) is approved.
- Whether to add `placement` and a typed "admission held" refusal to contract
  3.0 now; under the contract's own rule they cannot be minor additions
  later. Recommended: add both now.
- Two records still name the real chat server (`docs/d0/d1-acceptance.md`
  line 116 and one delivery record): redact or leave.
- t14: enabling publishing on a store with history publishes every past run
  from its first event; the broker address must be loopback.
- Langfuse: not installed on this host. The owner was asked whether I should
  bring it up from its own compose file; no answer yet. The live check of t29
  against a real Langfuse is mine to run on the host after t29 merges.
- Housekeeping: reject seven staged dev versions on npm, limit the `npm` and
  `pypi` environments to `main`, delete the stale remote branch
  `runs/d2-frame`, and two leftover local branches in the lobes-cli checkout.

### Next steps

1. Gate and merge t5, t12, t6 (t5 and t6 both touch `core/src/store/`).
2. Dispatch t7 (sonnet) and t11 (sonnet) after t6; then t8 (opus) after t7.
   Fold "unreadable run on the wire" into t8, as t4's report suggests.
3. When t15 and t29 end, gate them; t29's live Langfuse check follows.
4. Remove the merged result branches of the dispatched runs and the two smoke branches at
   the end, with the owner's go-ahead for forced deletes.
5. After wave 8 (t18 acceptance, t19 documents): bump the version, open the
   pull request through the `cicd` skill, and run the pre-PR review in
   OpenCode. Then `/validate-delivery` and `/summarize-delivery`.

## Start here in a new session

1. **Release workflow: stage on pull requests, publish on `main`.** Decided
   by the owner on 2026-11-25: a pull request stages a development version,
   `main` publishes the real one. The change is on branch
   `runs/npm-stage-on-pr` (0.15.1). See [The npm release](#the-npm-release).
2. **D2 framing** (fleet and recovery). Frame `d2-fleet-and-recovery`: 27
   explored surfaces, 27 claims (26 proposed, none confirmed by the owner)
   and 19 proposed honesty conditions. The announcement (`c1`) shows as
   confirmed only because `devague new` marks it so; the agent wrote it and
   the owner has not reviewed it. `/think` has added the before and after
   state, two success signals and the honesty conditions. Five hard questions
   wait for the owner; `q2` (which machines are the fleet) is blocking. Next:
   the owner's answers and confirmations (`devague review` lists them), then
   `converge` and `export`. See [Inputs for D2](#inputs-for-d2).

## What shipped

D0 and D1 of
[culture-agents#2](https://github.com/agentculture/culture-agents/issues/2):
a single-host control plane where an agent is dispatched, inspected, steered
and cancelled without chat, with truthful state after a restart.

| Pull request | What | Version |
| --- | --- | --- |
| #4 | D0 and D1 (all 17 plan tasks except `t5`'s merge) | 0.13.0 |
| #6 | validation records and the delivery summary | 0.13.1 |
| #7 | API version 2.0, the SonarCloud gate on `main`, ledger confirmations | 0.14.0 |
| #8 | closeout notes, `docs/current-spec.md` | 0.14.1 |
| #9 | delta `b5` approved, `b3` superseded | 0.14.2 |
| #10 | the core leaves the `0.0.0` placeholder; README and license in `core/` | 0.15.0 |

The devague flow is complete through `/summarize-delivery`. Deviations `d1`
to `d5`, lapses `l1` to `l15`, evidence `e1` to `e17` and deltas `b1` to `b5`
are approved by the owner; `b5` supersedes `b3`. Nothing in the ledger is
pending.

Last measured: 452 TypeScript tests pass (8 opt-in live checks skipped) and
1228 Python tests pass (9 skipped). The live acceptance stage passed 16 of 16
six times, the last at `92937aa` (PR #4's merge); it was not re-run after
that. Two hands-on sessions by another agent on the merged code ran eight
runs across both harnesses (submit, steer, cancel, busy and refusal probes),
all as the contract says; they are not in `docs/d0/d1-acceptance.md`.

## The npm release

- `@culture.dev/agents@0.15.0` is on npm, published by hand on 2026-11-25
  with the token held by `grant` (account `nachuo`, owner of the `culture.dev`
  org). It has no provenance attestation, because it did not come from CI.
  The registry copy was checked against a build of PR #10's commit with
  `scripts/npm_registry_matches.py`: `match`.
- npm also created a placeholder version `0.0.0-stage` ("Temporary package
  placeholder for staged publishing") during that publish. It is not
  `latest`. The owner may deprecate or remove it.
- The owner then configured the trusted publisher on npmjs.com (repository
  `agentculture/culture-agents`, workflow `publish.yml`, environment `npm`)
  and allowed both `npm publish` and `npm stage publish`. The first release
  through it was 0.15.1 on 2026-11-26 (PR #11's merge): `publish-npm`
  published with signed provenance, then PyPI published.
- On 2026-11-26 the owner created a second trusted publisher for a new
  `npm-stage` environment. The `npm-stage` job uses that environment, so a
  pull request no longer runs under the environment that may publish.
- `core/package.json`, the lockfile and `core/src/index.ts` now carry the
  same version as `pyproject.toml`. The version-bump script moves all of them
  together, and the release workflow fails when they differ.
- **Rule from the owner, still in force:** never publish to npm by hand
  without the owner's go-ahead at that moment.

### Stage on pull requests, publish on `main`

What `npm help stage` (npm 11.21.1, the version the workflow pins) says:

- `npm stage publish` puts a version in the registry where it is not publicly
  available. It needs no 2FA and works with any token type, trusted
  publishing included. It accepts `--provenance`, `--tag`, `--access` and
  `--dry-run`.
- `npm stage approve <stage-id>` and `npm stage reject <stage-id>` need the
  maintainer's 2FA. CI cannot do either.
- **A staged version and a published version share one version index: a
  version that is staged cannot be published, and the reverse.**
- Several versions of one package can be staged at once. A pre-release
  version needs an explicit `--tag`.

The design question that follows from the third point: a pull request cannot
stage the version that `main` will then publish. The two workable shapes are:

- **Stage a development version on the pull request**, for example
  `<version>-dev.<run number>` with `--tag dev`, as the `test-publish` job
  does on TestPyPI, and publish the real version on `main`. Staged
  development versions stay until someone rejects them with 2FA; whether npm
  expires them is not known.
- **Stage the real version on the pull request and approve it after the
  merge.** `main` then publishes nothing and only checks that the approved
  version matches. This breaks as soon as a pull request gets a second
  commit, because the same version cannot be staged twice.

The owner chose the first shape on 2026-11-25. The `npm-stage` job in
`.github/workflows/publish.yml` implements it for same-repository pull
requests: it stages `<version>-dev.<run number>.<run attempt>` with
`--tag dev` through the staging trusted publisher (`environment: npm-stage`,
`id-token: write`). The run attempt is in the version because a re-run cannot
stage the same version twice. The fork-safe `npm-dry-run` job stays.

Checked against npm's documentation (`docs.npmjs.com/staged-publishing`,
`/trusted-publishers`, `/cli/v11/commands/npm-stage`):

- `npm stage publish` works with a trusted publisher. `approve`, `reject`,
  `list` and `view` need interactive authentication and cannot use it.
- The docs state no expiry for staged versions and no limit on their number.
  npmjs.com can reject up to 100 at once.
- Staged publishing needs npm 11.15.0 or later and Node 22.14.0 or later.
- `0.0.0-stage` is the placeholder npm publishes when a package is first
  staged; the docs do not say whether it can be removed.

The first pull request that runs this job is also the first use of the
trusted publisher.

## Owner decisions in force

- TypeScript core `@culture.dev/agents` on npm, Python `agents` CLI on PyPI
  built on agentfront; the CLI checks the API version on connect. The control
  API is version 2.0.
- Runtime dependencies: `agentfront` and `jsonschema`. Others need approval.
- Harnesses run inside an NVIDIA OpenShell sandbox: Claude Code through the
  Vercel AI SDK adapter, OpenCode v2 through its server API. Codex is not
  verified.
- A run's repository enters the sandbox as a git bundle; commits return into
  `runs/<id>`. The host checkout is never written by a harness.
- Sibling repositories were changed by branch and pull request for the D0 and
  D1 work only. That permission ended with it: cross-repo work goes back to
  issues.
- A SonarCloud issue is marked Accepted only when the owner approved that
  issue. One was (S5332, the plain-HTTP default of the local model gateway).
  Findings are otherwise fixed in code.
- Local-model runs (OpenCode `gateway/cortex`, colleague) get no hard
  timeout and are resumed, not restarted.

## Open items

- `t5`: agentculture/culture#532 (the workspace map) is open on the culture
  repository.
- The `npm`, `pypi` and `testpypi` environments have no protection rules and
  no branch policy. Now that staging has its own environment, `npm` and
  `pypi` can be limited to the `main` branch (the owner's setting).
- Staged development versions wait for the owner's `npm stage reject`:
  `0.15.1-dev.43.1` to `0.15.1-dev.47.1` from PR #11, plus one per push of
  each later pull request.
- `culture-agents-run:dev`, the core's default image, points at an untested
  rebuild. The tested image is tagged `:sonar`; `:dev-prev` is the image of
  the first four live runs.
- The published explainer
  (<https://claude.ai/artifact/RoWVa9am389rfeHhFxEpD7>) was rebuilt on
  2026-11-26 with one tab per phase and pull request; its `Map` tab is the
  2026-11-24 page, kept unchanged.
- Local branches from this work that are merged and can be deleted:
  `runs/d0-d1-spec`, `runs/d0-d1-delivery`, `runs/d1-main-green`,
  `runs/d1-closeout`, `runs/d1-ledger-b5`, `runs/npm-bootstrap`. Three older
  local branches belong to the owner.

## Known gaps in the code

- A cancel whose grace period expires during retention cleanup leaves the
  sandbox without a retention record.
- The worker's `conflict` reply on a refused append has no test (reachable
  only in a race).
- `core/test/daemon/lifecycle.test.ts`, "SIGTERM stops cleanly…", failed once
  in CI's coverage run and passed on re-run. The cause is not known.
- `runs result` returns concatenated text; the contract names no place for a
  harness's final summary.
- `harness-smoke --stage live` fails on OpenCode when the local `cortex`
  model is unavailable.

## Inputs for D2

- [#5](https://github.com/agentculture/culture-agents/issues/5) holds the
  review follow-ups and four later comments: the five unknowns parked on the
  frame (daemon supervision, secrets in run logs, duplicate submit, local
  models from inside the sandbox, OpenShell churn), the broker question
  (MQTT), the flaky test, and two findings from the hands-on tests (run
  branches and worktrees accumulate with no review or cleanup path; steer is
  not preemption).
- Live control of a worker that survived a core restart is the main item: D1
  reports such a run from disk only.

## Machine state

- Commits use `git -c user.name="Ori Nachum" -c user.email=<the owner's
  email>` because no git identity is configured, and end with the two
  trailers used throughout `git log`.
- `.eidetic/memory/default__public.jsonl` is modified by `/recall` and is
  deliberately never committed.
- The OpenShell 0.1.10 gateway used for the live runs was started from a
  session scratch directory and does not survive that session's cleanup. Its
  providers hold real credentials; three (`codex`, `claude-code`,
  `claude-npm`) are unused. A new session that needs live runs must set up a
  gateway again (`docs/d0/d1-acceptance.md` records how the runs were made).
  **Never source a gateway environment file into a shell used for other
  tools**: it changes `XDG_CONFIG_HOME`, after which `gh` reports it is not
  logged in and OpenCode cannot find its running service.
- To use the npm token without showing it: a temporary npmrc holding
  `//registry.npmjs.org/:_authToken=${NPM_ACCESS_TOKEN}` and
  `grant run --inject NPM_ACCESS_TOKEN=NPM_ACCESS_TOKEN -- npm --userconfig <that file> …`.
  The local npm is 9.2.0 and does not know `npm stage`; use
  `npx npm@11.21.1`.
- Sibling worktrees from this work: `~/git/.worktrees.culture/workspace-map`
  (PR #532, still needed) and `~/git/.worktrees.agentfront/public-cli-hooks`
  (PR #60 is merged; kept only because a local tool log in it is modified).
