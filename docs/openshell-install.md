# Installing OpenShell for the real harnesses

The Claude Code and OpenCode harnesses run inside an NVIDIA OpenShell sandbox.
Without OpenShell the core reports them `unavailable`, and `agents doctor`
warns under the check `sandbox`. The stub harness needs none of this. This page
installs OpenShell 0.1.10 at user level, with no root, in a durable place.

Keep everything under `$HOME/.local/share/culture-agents/openshell`, never under
`/tmp`: a setup made in a temporary directory was lost at a reboot, which is why
this page exists. The paths below are placeholders you may change.

What was run: the steps below, on an x86_64 Linux host, on 2026-12-11. The same
steps were run on an aarch64 host that day with the `aarch64` release files
(`openshell-aarch64-unknown-linux-musl.tar.gz`,
`openshell-gateway-aarch64-unknown-linux-gnu.tar.gz`), fetched with `curl` from
the release's download address, up to the image build; no provider was created
and no run with a real harness was made there. Not done and not verified: a
real harness on aarch64 and an upgrade of OpenShell. On that host the gateway
took about 12 seconds after its start before it accepted a connection.

## 1. Download and install the binaries

```bash
set -e    # stop at the first failure: nothing is unpacked after a failed checksum
DIR="${XDG_DATA_HOME:-$HOME/.local/share}/culture-agents/openshell"
mkdir -p "$DIR/download" "$DIR/bin"
cd "$DIR/download"
for f in openshell-x86_64-unknown-linux-musl.tar.gz \
         openshell-gateway-x86_64-unknown-linux-gnu.tar.gz \
         openshell-checksums-sha256.txt \
         openshell-gateway-checksums-sha256.txt; do
  gh release download v0.1.10 --repo NVIDIA/OpenShell -p "$f"
done
# each line must print "<file>: OK"; grep fails, and the block stops, when one does not
sha256sum -c --ignore-missing openshell-checksums-sha256.txt \
  | grep -x 'openshell-x86_64-unknown-linux-musl.tar.gz: OK'
sha256sum -c --ignore-missing openshell-gateway-checksums-sha256.txt \
  | grep -x 'openshell-gateway-x86_64-unknown-linux-gnu.tar.gz: OK'
tar -xzf openshell-x86_64-unknown-linux-musl.tar.gz
tar -xzf openshell-gateway-x86_64-unknown-linux-gnu.tar.gz
install -m 0755 openshell openshell-gateway "$DIR/bin/"
set +e
```

Run the block in a shell of its own (`bash`, then paste), so `set -e` does not
close your login shell. The commands below call the two programs by their full
path, `"$DIR/bin/openshell"`, so an older `openshell` on your PATH is never the
one that runs; the core is given the same path in step 6. If the names
of the unpacked files differ in a later release, install the two executables
under the names `openshell` and `openshell-gateway`.

## 2. Gateway certificates

```bash
"$DIR/bin/openshell-gateway" generate-certs --output-dir "$DIR/tls" \
  --server-san host.openshell.internal
```

The directory must then hold `ca.crt`, `client/tls.crt` and `client/tls.key`;
`agents doctor` checks for those three files.

## 3. The gateway as a systemd user unit

Write `$HOME/.config/systemd/user/culture-agents-openshell-gateway.service`:

```ini
[Unit]
Description=OpenShell gateway for culture-agents

[Service]
Environment=OPENSHELL_LOCAL_TLS_DIR=%h/.local/share/culture-agents/openshell/tls
ExecStart=%h/.local/share/culture-agents/openshell/bin/openshell-gateway
Restart=on-failure

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now culture-agents-openshell-gateway.service
```

It binds 127.0.0.1:17670. Register it with the CLI and check:

```bash
export OPENSHELL_LOCAL_TLS_DIR="$DIR/tls"
"$DIR/bin/openshell" gateway add https://127.0.0.1:17670 --local --name openshell
"$DIR/bin/openshell" status        # says Connected
```

## 4. The OpenCode credential provider

OpenCode needs a model to talk to: an OpenAI-compatible **model gateway on the
host, port 8001**, serving the model the core names (`gateway/worker` unless
`opencode.model` says otherwise). This page does not install one. Without it the
provider below is created and the harness reads `available`, but a run's turn
fails when it calls the model.

Run these from the root of a culture-agents checkout:

```bash
"$DIR/bin/openshell" provider profile lint -f core/policy/profiles/culture-agents-local-gateway.yaml
"$DIR/bin/openshell" provider profile import -f core/policy/profiles/culture-agents-local-gateway.yaml
```

Then create the provider. The key is supplied by your secret manager for that
one process; never type it on the command line. For example, with `grant`:

```bash
grant run --inject LOBES_GATEWAY_KEY=<secret name> -- \
  "$DIR/bin/openshell" provider create --name lobes --type culture-agents-local-gateway \
  --credential LOBES_GATEWAY_KEY
```

The Claude Code provider is named `claude-sub` (the core's default) and uses
`core/policy/profiles/culture-agents-claude-subscription.yaml`. The token comes
from `claude setup-token`, kept in your secret manager:

```bash
"$DIR/bin/openshell" provider profile lint   -f core/policy/profiles/culture-agents-claude-subscription.yaml
"$DIR/bin/openshell" provider profile import -f core/policy/profiles/culture-agents-claude-subscription.yaml
grant run --inject CLAUDE_CODE_OAUTH_TOKEN=<secret name> -- \
  "$DIR/bin/openshell" provider create --name claude-sub \
  --type culture-agents-claude-subscription --credential CLAUDE_CODE_OAUTH_TOKEN
```

This profile lets only the bridge under `/usr/local/lib/ai-sdk-harness/` reach
the model. An image built with `--claude-compat` (the default before 0.21.2)
starts the bridge from a second copy elsewhere, and every Claude Code run then
fails after about three minutes with "API Error: Connection refused". Rebuild
the image (section 5) if yours is older.

## 5. The run image

The image is built from a culture-agents checkout and needs a running Docker
daemon, `npm ci` run in `core/` first, and an OpenCode binary of the version the
script expects (`--opencode PATH`, `$OPENCODE_BIN` or `opencode` on PATH; the
header of `core/image/build.sh` says which version):

```bash
(cd core && npm ci)
core/image/build.sh      # builds culture-agents-run:dev
```

`--tag NAME` builds under another name; the core then needs `"image": "NAME"`
in the file of section 6 and a restart. The build was run on 2026-12-11 with
`--tag` and both harnesses then completed a run from that image.

## 6. Tell the core where things are

Write `${XDG_CONFIG_HOME:-$HOME/.config}/culture-agents/harness.json` (the core
reads it from there; `CULTURE_AGENTS_HARNESS_CONFIG` names another file):

```json
{"gateway": {"tlsDir": "<dir>/tls", "name": "openshell"}, "openshellBin": "<dir>/bin/openshell"}
```

Add `"stub": true` only if you also want the stub harness listed. The file is
read at the core's start, so restart the core
(`systemctl --user restart culture-agents-core.service`), then:

```bash
agents agents list       # shows: harness opencode (available ...)
agents doctor            # the sandbox check is ok
```

Environment variables override the file; the full table is in
`core/src/harness/config.ts`. The core's own answer (`agents agents list`) is
authoritative: `agents doctor` only looks for the binary and the three TLS
files, and does not contact the core, the gateway or Docker.
