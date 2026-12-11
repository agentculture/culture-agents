# The core as a service

The core daemon must start with the machine. A core started by hand does not
come back after a restart, and whatever depends on its control socket (for
example culture-chat's run bridge) keeps failing until someone starts it
again. `agents service` installs the core as a systemd user unit,
`culture-agents-core.service`, so systemd starts it and restarts it after a
failure.

## What the unit is

A user unit in `$XDG_CONFIG_HOME/systemd/user/culture-agents-core.service`
(else `.config/systemd/user/` under the home directory):

```ini
# Written by 'agents service install'; the next install replaces it (<this page>).
[Unit]
Description=culture-agents core (the agent control plane daemon)
Documentation=<this page>

[Service]
Type=simple
ExecStart=/usr/bin/node /opt/culture-agents/core/dist/src/daemon/main.js
KillMode=process
Environment=CULTURE_AGENTS_HARNESS_STUB=1
EnvironmentFile=/opt/culture-agents/core.env
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
```

`ExecStart` holds absolute paths: the Node.js binary (`--node`, default the
`node` on PATH) and the built daemon entry (`--core-main`). `Environment=`
lines come from `--env` and `EnvironmentFile=` lines from `--env-file`. The
file is readable by its owner only.

`KillMode=process` is what keeps a run alive across a stop of the unit. The
core starts one worker process per run; the worker is the core's child and
stays in the unit's control group. With systemd's default, a stop or restart
of the unit would end every process in that group, so every running run. With
`KillMode=process` only the core is stopped: the workers go on, and the next
core takes them back (`docs/d2/part-one.md`). systemd may log such workers as
left-over processes at the next start; that is expected.

Seen on a real machine (2026-12-07) with two throwaway user units, each
holding a detached child: stopped with systemd's default, the child was gone;
stopped with `KillMode=process`, the child was still running. A real run's
worker across a restart of this unit is NOT VERIFIED.

## Commands

```bash
agents service install --core-main <core>/dist/src/daemon/main.js           # dry run
agents service install --core-main <core>/dist/src/daemon/main.js --apply   # do it
agents service status                                                       # 0 when healthy
agents service uninstall --apply
```

- `install` and `uninstall` are dry runs unless `--apply` is given: they print
  the unit and the steps, one per line, and change nothing.
- `install --apply` writes the unit, runs `systemctl --user daemon-reload`,
  checks that the user manager loaded that very file, runs
  `systemctl --user enable --now culture-agents-core.service`, waits until the
  control socket accepts a connection (15 s, `--wait <seconds>` to change it)
  and then checks that the unit is active. A step that fails is exit 2, names
  the step and the journal, and nothing done before it is undone: run the
  command again, or uninstall.
- Over an installed unit: the file is replaced; a running core is restarted
  only when the unit's text changed (its workers are left running), a stopped
  one is started, and a core that runs the same text is left alone.
- `install --apply` refuses two things. A core that is not the unit and already
  answers on the socket (one started by hand): stop it first, or the unit's
  core would exit at once and be restarted without end. And a replacement that
  would drop an `Environment=` or `EnvironmentFile=` line the installed unit
  carries (its socket or state directory, say): pass the setting again, or add
  `--drop-settings`. The dry run lists what would be dropped.
- The unit directory is read from this shell's `XDG_CONFIG_HOME`. The user
  manager reads that directory only when the variable is in its own
  environment; when it is not, the check after the reload fails and says so.
- `--core-main` is required unless `CULTURE_AGENTS_CORE_MAIN` is set.
- `--env NAME=VALUE` takes only `CULTURE_AGENTS_*` names, and refuses a name
  with KEY, TOKEN, SECRET or PASSWORD in it: put such a value in a file of
  yours with mode 0600 and pass `--env-file <path>`. The file must be a plain
  file of this user with no group or other permission bits, in a directory
  others may not write; its content is never read or printed. The check is
  made at install time only. This also holds for names that are not secrets but
  carry one of those words, such as `CULTURE_AGENTS_OPENCODE_KEY_ENV`.
- A value is refused when systemd would read it differently or it would hide
  part of a line: whitespace, a control character, quotes, a backslash, and
  any of `% $ ; # * ? [ ]` (`EnvironmentFile=` expands wildcards). A setting
  that names a place (`..._SOCKET`, `..._DIR`, `..._BIN`, `..._MAIN`) must be
  an absolute path.
- `status` reports the unit file, `is-enabled`, `is-active`, lingering and
  whether the socket answers. It exits 0 when the unit is installed, enabled,
  active and the socket answers, else 2 with a hint. `starts_with_machine` is
  true only when the unit is enabled and lingering is on. It probes the socket
  the installed unit gives its core with `Environment=`, else this CLI's own.
  `--json` gives the same facts.
- `uninstall --apply` runs `systemctl --user disable --now`, removes the file
  and reloads systemd. The core stops. The stored runs and the state stay where
  they are; the workers of running runs are left running, with no core to
  control them until one is started.

The socket the wait uses is this CLI's own resolution:
`CULTURE_AGENTS_SOCKET`, else `$XDG_RUNTIME_DIR/culture-agents/core.sock`, else
`${XDG_STATE_HOME:-$HOME/.local/state}/culture-agents/core.sock`, or the
`CULTURE_AGENTS_SOCKET` given with `--env`. The core resolves the same way in
the environment systemd gives it, so when the shell you install from has
another `XDG_RUNTIME_DIR` than the user manager, pass
`--env CULTURE_AGENTS_SOCKET=<path>` and set the same variable for the CLI.

## Lingering

A user unit starts with the machine only when lingering is on for the user;
without it, systemd starts the user's units at the first login. `install` and
`status` read `loginctl show-user <user> -p Linger` and, when it is not `yes`,
print the command to run once:

```bash
loginctl enable-linger <user>
```

The CLI never runs it.

## Logs

```bash
journalctl --user -u culture-agents-core.service
systemctl --user status culture-agents-core.service
```

## What it does not do

- It installs no npm package and upgrades nothing. The operator installs and
  builds the core (`npm ci && npm run build` in `core/`, or the npm package)
  and points `--core-main` at it. The sandbox the real harnesses need (OpenShell)
  is installed separately: see [openshell-install.md](openshell-install.md). After an upgrade of the core in place, restart
  the unit (`systemctl --user restart culture-agents-core.service`); the
  workers of running runs are left running and the new core takes them back.
- It does not work without systemd, and it was written for Linux. The rest of
  the CLI does not need either.
- It does not run `loginctl enable-linger`.
- It does not set `PATH` for the core. The core runs tools such as `git`,
  `openshell` and `docker` from the user manager's PATH; point it at others
  with `--env CULTURE_AGENTS_OPENSHELL_BIN=<path>` or
  `--env CULTURE_AGENTS_DOCKER_BIN=<path>`.
- It writes no system unit and needs no root.
