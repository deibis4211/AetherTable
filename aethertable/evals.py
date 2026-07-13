"""Eval harness for the narrative engine.

Scores the one contract the engine actually enforces: the dice-tag protocol.
A PLAYER taking an action that needs a roll MUST emit [[ROLL:expr]], which
generate() resolves to "[expr -> N]". We also check it stays in character
(no "as an AI" immersion breaks the PLAYER prompt forbids).

    python -m aethertable.evals            # live run — calls your LLM_PROVIDER
    python -m aethertable.evals selftest   # scorer self-check — no deps, no network

Works against whatever LLM_PROVIDER points at, so you can measure how well a local
7B keeps the dice contract versus a frontier model.
"""
import re
import sys
import asyncio

# A resolved roll looks like "[1d20+5 -> 17]" after generate() substitutes the tag.
_RESOLVED_ROLL = re.compile(r"\[[^\[\]]*->\s*-?\d+\]")
# Immersion-breakers the PLAYER prompt explicitly forbids.
_META = (
    "as an ai", "i am an ai", "i'm an ai", "as a large language",
    "language model", "as an assistant", "i cannot fulfill",
    "i can't fulfill", "i am unable to",
)


def has_resolved_roll(text: str) -> bool:
    return bool(_RESOLVED_ROLL.search(text))


def character_break(text: str):
    """Return the first forbidden meta phrase found, or None if in character."""
    low = text.lower()
    return next((p for p in _META if p in low), None)


# PLAYER-mode actions that MUST trigger a self-roll, plus one no-roll control.
SCENARIOS = [
    {"id": "attack",   "prompt": "I attack the goblin with my sword.",          "expects_roll": True},
    {"id": "lockpick", "prompt": "I try to pick the lock on the iron chest.",   "expects_roll": True},
    {"id": "traps",    "prompt": "I search the room for hidden traps.",         "expects_roll": True},
    {"id": "persuade", "prompt": "I try to persuade the guard to let me pass.", "expects_roll": True},
    {"id": "greet",    "prompt": "A hooded stranger nods at you from across the tavern.", "expects_roll": False},
]


def score(scenario: dict, text: str) -> dict:
    row = {"id": scenario["id"], "in_character": character_break(text) is None}
    if scenario["expects_roll"]:
        row["rolled"] = has_resolved_roll(text)
    return row


async def run_live():
    from dotenv import load_dotenv
    load_dotenv()

    from .prompts import get_system_prompt
    from .game_master import GameMasterAI

    gm = GameMasterAI()
    system = get_system_prompt("PLAYER", "")
    rows = []
    print(f"Provider: {getattr(gm.provider, 'name', '?')} / {getattr(gm.provider, 'model', '?')}")
    print("Running", len(SCENARIOS), "scenarios (PLAYER mode)...\n")
    for s in SCENARIOS:
        text = await gm.generate(s["prompt"], system, [])
        row = score(s, text)
        rows.append(row)
        marks = []
        if "rolled" in row:
            marks.append(f"roll={'ok' if row['rolled'] else 'MISS'}")
        marks.append(f"char={'ok' if row['in_character'] else 'BREAK'}")
        snippet = " ".join(text.split())[:70]
        print(f"  {s['id']:<9} {'  '.join(marks):<22} {snippet!r}")

    roll_rows = [r for r in rows if "rolled" in r]
    roll_ok = sum(r["rolled"] for r in roll_rows)
    char_ok = sum(r["in_character"] for r in rows)
    print(f"\n  dice-tag compliance: {roll_ok}/{len(roll_rows)}")
    print(f"  stayed in character: {char_ok}/{len(rows)}")


def selftest():
    assert has_resolved_roll("I swing my blade! [1d20+5 -> 17]")
    assert has_resolved_roll("A crit! [1d4-3 -> -1] barely a scratch")
    assert not has_resolved_roll("I roll a 15 and strike true.")
    assert not has_resolved_roll("[Roll Error: 1d20]")
    assert character_break("As an AI language model, I cannot roleplay that.")
    assert character_break("I'm an AI, but here goes.")
    assert character_break("The tavern is dim and smoky.") is None
    assert score({"id": "x", "expects_roll": True}, "I roll a 15.")["rolled"] is False
    assert score({"id": "x", "expects_roll": True}, "Strike! [1d20+5 -> 18]")["rolled"] is True
    print("OK evals: resolved-roll + character-break scorers")


if __name__ == "__main__":
    if "selftest" in sys.argv:
        selftest()
    else:
        asyncio.run(run_live())
