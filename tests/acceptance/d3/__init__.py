"""D3 acceptance: chat cannot affect a run, and the contract and core source stay chat-free.

``test_chat_independence.py`` starts a real core with the stub harness, a real culture-chat node
and the run bridge, stops the node and checks the runs; it reads NOT VERIFIED when no
``culture-chat`` executable is found (``CULTURE_AGENTS_ACCEPTANCE_CULTURE_CHAT`` or PATH).
``test_no_chat_in_core_or_contract.py`` needs no chat and always runs. The deliberate-fault check
is recorded in ``docs/d3/chat-independence-fault-check.md``.
"""
