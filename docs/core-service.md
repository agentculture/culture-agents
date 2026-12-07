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
[Unit]
Description=culture-agents core (the agent control plane daemon)

[Service]
Type=simple
ExecStart=/usr/bin/node /opt/culture-agents/core/dist/src/daemon/main.js
Environment=CULTURE_AGENTS_HARNESS_STUB=1
EnvironmentFile=/opt/culture-agents/core.env
Restart=on-failure
RestartSec=5

[Install]
WantedBy=default.target
```

`ExecStart` holds absolute paths: the Node.js binary (`--node`, default the
`node` on PATH) and the built daemon entry (`--core-main`). `Environment=`
lines come from `--env` and `EnvironmentFile=` lines from `--env-file`.

## Commands

```bash
agents service install --core-main <core>/dist/src/daemon/main.js           # dry run
agents service install --core-main <core>/dist/src/daemon/main.js --apply   # do it
agents service status                                                       # 0 when healthy
agents service uninstall --apply
```

- `install` and `uninstall` are dry runs unless `--apply` is given: they print
  the unit and the steps, one per line, and change nothing.
- `install --apply` writes the unit, runs `systemctl --user daemon-reload` and
  `systemctl --user enable --now culture-agents-core.service`, then waits until
  the control socket accepts a connection (15 s, `--wait <seconds>` to change
  it). If it does not, the verb exits 2 and names the journal. Installing over
  an installed unit replaces the file and restarts the core (the steps say so).
- `--core-main` is required unless `CULTURE_AGENTS_CORE_MAIN` is set.
- `--env NAME=VALUE` takes only `CULTURE_AGENTS_*` names, and refuses a name
  with KEY, TOKEN, SECRET or PASSWORD in it: put such a value in a file of
  yours with mode 0600 and pass `--env-file <path>`. The file must be a plain
  file of this user with no group or other permission bits; its content is
  never read or printed. This also holds for names that are not secrets but
  carry one of those words, such as `CULTURE_AGENTS_OPENCODE_KEY_ENV`.
- `status` reports the unit file, `is-enabled`, `is-active`, lingering and
  whether the socket answers. It exits 0 when the unit is installed, active and
  the socket answers, else 2 with a hint. `--json` gives the same facts.
- `uninstall --apply` runs `systemctl --user disable --now`, removes the file
  and reloads systemd. The core's runs and state stay where they are.

The socket the wait and `status` use is this CLI's own resolution:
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
  and points `--core-main` at it. After an upgrade of the core in place, restart
  the unit (`systemctl --user restart culture-agents-core.service`).
- It does not run `loginctl enable-linger`.
- It does not set `PATH` for the core. The core runs tools such as `git`,
  `openshell` and `docker` from the user manager's PATH; point it at others
  with `--env CULTURE_AGENTS_OPENSHELL_BIN=<path>` or
  `--env CULTURE_AGENTS_DOCKER_BIN=<path>`.
- It writes no system unit and needs no root.
