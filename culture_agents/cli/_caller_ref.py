"""The caller reference of a submit (API 4.0), built from flags and checked against the contract."""

from __future__ import annotations

from typing import Any

from culture_agents.cli import _contract
from culture_agents.cli._errors import EXIT_USER_ERROR, CliError


def _bad(message: str) -> CliError:
    return CliError(
        code=EXIT_USER_ERROR,
        message=message,
        remediation="see 'agents explain runs submit' for the caller reference flags",
    )


def build(given: list[str] | None) -> dict[str, Any] | None:
    """``{"scheme", "values"}`` from ``--caller-ref SCHEME NAME=VALUE [NAME=VALUE ...]``.

    None when the flag is not given. Validated here against the contract, so a bad
    reference is a user error before anything is sent.
    """
    if not given:
        return None
    scheme, pairs = given[0], given[1:]
    if not pairs:
        raise _bad("--caller-ref takes a scheme and at least one NAME=VALUE")
    values: dict[str, str] = {}
    for pair in pairs:
        name, sep, value = pair.partition("=")
        if not sep:
            raise _bad(f"--caller-ref takes NAME=VALUE pairs after the scheme, not {pair!r}")
        if name in values:
            raise _bad(f"--caller-ref names {name!r} twice")
        values[name] = value
    ref = {"scheme": scheme, "values": values}
    found = _contract.problem("caller_ref", ref)
    if found:
        raise _bad(f"the caller reference is not valid: {found}")
    return ref
