# Installing OpenShell for the real harnesses

The Claude Code and OpenCode harnesses run inside an NVIDIA OpenShell sandbox.
Without OpenShell the core reports them `unavailable`, and `agents doctor`
warns under the check `sandbox`. The stub harness needs none of this. This page
installs OpenShell 0.1.10 at user level, with no root, in a durable place.

Keep everything under `$HOME/.local/share/culture-agents/openshell`, never under
`/tmp`: a setup made in a temporary directory was lost at a reboot, which is why
this page exists. The paths below are placeholders you may change.

What was run: the steps below, on an x86_64 Linux host, on 2026-12-11. Not done
and not verified: aarch64, the Claude Code provider (`claude-sub`), and an
upgrade of OpenShell.

## 1. Download and install the binaries

```bash
DIR=$HOME/.local/share/culture-agents/openshell
mkdir -p "$DIR/download" "$DIR/bin" $HOME/.local/bin
cd "$DIR/download"
for f in openshell-x86_64-unknown-linux-musl.tar.gz \
         openshell-gateway-x86_64-unknown-linux-gnu.tar.gz \
         openshell-checksums-sha256.txt \
         openshell-gateway-checksums-sha256.txt; do
  gh release download v0.1.10 --repo NVIDIA/OpenShell -p "$f"
done
sha256sum -c --ignore-missing openshell-checksums-sha256.txt
sha256sum -c --ignore-missing openshell-gateway-checksums-sha256.txt
tar -xzf openshell-x86_64-unknown-linux-musl.tar.gz
tar -xzf openshell-gateway-x86_64-unknown-linux-gnu.tar.gz
install -m 0755 openshell openshell-gateway "$DIR/bin/"
ln -sf "$DIR/bin/openshell" $HOME/.local/bin/openshell
ln -sf "$DIR/bin/openshell-gateway" $HOME/.local/bin/openshell-gateway
```

Check that both `sha256sum -c` lines say `OK` before you unpack. If the names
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
OPENSHELL_LOCAL_TLS_DIR="$DIR/tls" openshell gateway add https://127.0.0.1:17670 \
  --local --name openshell
openshell status        # says Connected
```

## 4. The OpenCode credential provider

Run these from the root of a culture-agents checkout:

```bash
openshell provider profile lint -f core/policy/profiles/culture-agents-local-gateway.yaml
openshell provider profile import -f core/policy/profiles/culture-agents-local-gateway.yaml
```

Then create the provider. The key is supplied by your secret manager for that
one process; never type it on the command line. For example, with `grant`:

```bash
grant run --inject LOBES_GATEWAY_KEY=<secret name> -- \
  openshell provider create --name lobes --type culture-agents-local-gateway \
  --credential LOBES_GATEWAY_KEY
```

The Claude Code provider (`claude-sub`) uses
`core/policy/profiles/culture-agents-claude-subscription.yaml`; it was not set
up for this page and is NOT VERIFIED.

## 5. The run image

```bash
core/image/build.sh      # builds culture-agents-run:dev
```

## 6. Tell the core where things are

Write `$HOME/.config/culture-agents/harness.json`:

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
