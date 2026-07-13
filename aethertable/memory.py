"""Pure conversation-memory helpers — no I/O, no third-party deps, unit-testable.

The live window keeps the most recent turns verbatim; as older turns fall out of
that window they're handed to the summarizer instead of being dropped, so nothing
is truly forgotten. History is the provider-neutral [{"role", "content"}] shape.
"""


def take_overflow(history: list, window: int, chunk: int) -> list:
    """When history outgrows window+chunk, pop and return the oldest `chunk`
    entries (the ones leaving the live window). Otherwise return [] and leave
    history untouched. Mutates `history` in place."""
    if len(history) >= window + chunk:
        dropped = history[:chunk]
        del history[:chunk]
        return dropped
    return []


def format_turns(entries: list) -> str:
    """Render [{"role", "content"}] turns as plain 'Who: text' lines for the
    summarizer prompt."""
    out = []
    for e in entries:
        who = "Player" if e.get("role") == "user" else "DM"
        out.append(f"{who}: {e.get('content', '')}")
    return "\n".join(out)


if __name__ == "__main__":
    h = [{"role": "user", "content": f"m{i}"} for i in range(10)]
    # window 6 + chunk 3 = threshold 9; len 10 >= 9 -> drop oldest 3
    dropped = take_overflow(h, window=6, chunk=3)
    assert [e["content"] for e in dropped] == ["m0", "m1", "m2"], dropped
    assert len(h) == 7
    # below threshold -> nothing moves
    assert take_overflow(h, window=60, chunk=20) == []
    assert format_turns([{"role": "user", "content": "hi"},
                         {"role": "assistant", "content": "welcome"}]) == "Player: hi\nDM: welcome"
    print("memory OK")
