"""Explain entries of the ``service`` noun group (the core as a systemd user unit)."""

from __future__ import annotations

_UNIT = "culture-agents-core.service"
_JOURNAL = f"journalctl --user -u {_UNIT}"

_SERVICE = f"""\
# agents service

Noun group that installs the core daemon as the systemd user unit `{_UNIT}`,
so the core starts with the machine and restarts 5 s after it fails. It does
not install or upgrade the core: the operator installs and builds it
(`npm ci && npm run build` in `core/`, or the npm package) and points
`--core-main` at the built `dist/src/daemon/main.js`.

## Verbs

- `agents service install --core-main <path> [--apply]` — write the unit,
  enable and start it, wait for the control socket.
- `agents service status` — the unit file, `is-enabled`, `is-active`,
  lingering and the control socket.
- `agents service uninstall [--apply]` — stop, disable and remove the unit.

`install` and `uninstall` are dry runs unless `--apply` is given: they print
what they would do and change nothing. None of them needs the core running.

## Lingering

A user unit starts with the machine only when lingering is on for the user.
`install` and `status` read `loginctl show-user <user> -p Linger` and, when it
is not `yes`, print the command to run once, `loginctl enable-linger <user>`.
They never run it.

## Logs

    {_JOURNAL}
"""

_INSTALL = f"""\
# agents service install

Writes `$XDG_CONFIG_HOME/systemd/user/{_UNIT}` (else
`~/.config/systemd/user/`), then runs `systemctl --user daemon-reload` and
`systemctl --user enable --now {_UNIT}`, then waits until the core's control
socket accepts a connection (15 s by default, `--wait <seconds>` to change it,
at most 600). The socket is the one this CLI resolves (`CULTURE_AGENTS_SOCKET`,
else `$XDG_RUNTIME_DIR/culture-agents/core.sock`, else the state home), or the
`CULTURE_AGENTS_SOCKET` given with `--env`. If the socket does not answer in
time, the verb exits 2 with a hint naming `{_JOURNAL}`.

Installing over an installed unit replaces the file, enables it and restarts
the service (the steps say so). Without `--apply` nothing changes: the unit
text and the steps are printed.

## Flags

- `--core-main <path>` — the built daemon entry, `.../dist/src/daemon/main.js`.
  Required unless `CULTURE_AGENTS_CORE_MAIN` is set; it must be a file.
- `--node <path>` — the Node.js binary (default: `node` on PATH; none found is
  exit 2). Absolute paths are written into the unit.
- `--env NAME=VALUE` (repeatable) — an `Environment=` line. Only names that
  start with `CULTURE_AGENTS_`; a name containing KEY, TOKEN, SECRET or
  PASSWORD is refused: put it in a file and use `--env-file`.
- `--env-file <path>` (repeatable) — an `EnvironmentFile=` line. The file must
  exist, be a plain file of this user and have mode 0600 or stricter. Its
  content is never read or printed.
- `--wait <seconds>` — how long to wait for the socket after the start.
- `--drop-settings` — replace an installed unit although the new one lacks an
  `Environment=` or `EnvironmentFile=` line that one carries (else refused).
- `--apply` — change the machine.

A value with whitespace, a control character, quotes, a backslash or any of
`% $ ; # * ? [ ]` is refused, because systemd would read it differently. A
setting that names a place (a socket, a directory, a binary) must be an
absolute path.

The unit carries `KillMode=process`: a stop or restart of the unit stops the
core only, and the workers of running runs are left running for the next core
to take back. A running core is restarted only when the unit's text changed.
`--apply` refuses to start the unit while a core that is not the unit answers
on the socket, checks that the user manager loaded the file it wrote, and
checks that the unit is active after the socket answers. A failed step is not
undone.

## Usage

    agents service install --core-main /opt/culture-agents/core/dist/src/daemon/main.js
    agents service install --core-main /opt/culture-agents/core/dist/src/daemon/main.js --apply
    CULTURE_AGENTS_CORE_MAIN=/opt/culture-agents/core/dist/src/daemon/main.js \\
        agents service install --env CULTURE_AGENTS_HARNESS_STUB=1 --json

Exit codes: 0 done (or dry run); 1 a refused flag value, or settings that
would be dropped without `--drop-settings`; 2 no Node.js on PATH, no
systemctl, a unit directory that cannot be read, another core on the socket,
or a step that failed (the socket that never answered included).
"""

_STATUS = f"""\
# agents service status

Reports whether `{_UNIT}` is installed (its file), what
`systemctl --user is-enabled` and `is-active` say of it, whether lingering is
on for the user, and whether the control socket accepts a connection. The
facts go to stdout (`--json`: `unit_file`, `enabled`, `active`, `linger`,
`enable_linger`, `starts_with_machine`, `socket`, `socket_accepts`, `healthy`
and the paths). The socket probed is the one the installed unit gives its
core, else this CLI's own.

Exit 0 when the unit is installed, enabled, active and the socket answers. Otherwise
exit 2, with the first problem on stderr and a hint (`{_JOURNAL}` when the
unit is not active or the socket does not answer). Lingering off is reported
with the command to run, and does not change the exit code.

## Usage

    agents service status
    agents service status --json
"""

_UNINSTALL = f"""\
# agents service uninstall

With `--apply`: `systemctl --user disable --now {_UNIT}`, remove the unit
file, `systemctl --user daemon-reload`. Without it, a dry run that prints
those steps. When the unit is not installed it says so and exits 0. The core
stops. The stored runs and the state are left where they are, and the workers
of running runs are left running, with no core until one is started.

## Usage

    agents service uninstall
    agents service uninstall --apply --json
"""

_NOUN = ("service",)

SERVICE_ENTRIES: dict[tuple[str, ...], str] = {
    _NOUN: _SERVICE,
    _NOUN + ("install",): _INSTALL,
    _NOUN + ("status",): _STATUS,
    _NOUN + ("uninstall",): _UNINSTALL,
}
