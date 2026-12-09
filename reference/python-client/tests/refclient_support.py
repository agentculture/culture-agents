"""Paths and constants the reference client's tests share (a plain module: no test package)."""

from __future__ import annotations

from pathlib import Path

HERE = Path(__file__).resolve().parent
MODULE_PATH = HERE.parent / "control_client.py"
REPO_ROOT = HERE.parents[2]
CALLER = {"kind": "operator", "id": "thor-operator"}
