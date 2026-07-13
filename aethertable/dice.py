"""Deterministic dice — the one thing the AI is never allowed to imagine.

The model emits a [[ROLL:expr]] tag; the server calls roll_dice() with a real RNG
and substitutes the result. One parser covers every supported system's mechanic.
"""
import random
import re

# NdM [!] [kh/kl N] [+/-K]  ->  e.g. 1d20+5, 3d20kh1, 2d20kl1, 1d10!+7, 1d100
_DICE_RE = re.compile(r"^(\d*)d(\d+)(!)?(k[hl]\d+)?([+-]\d+)?$")


def roll_die(sides: int) -> int:
    """Roll a single die with N sides."""
    if sides < 1:
        return 0
    return random.randint(1, sides)


def _roll_one(sides: int, explode: bool) -> int:
    """Roll one die, exploding on the max face if requested (capped to avoid runaway)."""
    total = last = roll_die(sides)
    if explode and sides > 1:
        for _ in range(20):
            if last < sides:
                break
            last = roll_die(sides)
            total += last
    return total


def roll_dice(expression: str) -> dict:
    """
    Parse and roll a dice expression. Supports every system's mechanic:
      NdM             1d20, 2d6, 1d100
      NdM+K / NdM-K   flat modifier              (D&D / Pathfinder d20 + mod)
      NdM!            exploding dice (reroll+add on max)   (Cyberpunk RED d10)
      NdMkhX / NdMklX keep the X highest / lowest dice     (Ordem Paranormal d20 pool)
    Combine freely, e.g. 3d20kh1, 1d10!+7, 2d20kl1.
    """
    try:
        expr = expression.replace(" ", "").lower()
        m = _DICE_RE.match(expr)
        if not m:
            return {"error": f"Invalid dice expression: {expression}"}

        count = int(m.group(1)) if m.group(1) else 1
        sides = int(m.group(2))
        explode = m.group(3) == "!"
        keep = m.group(4)                       # 'kh1' / 'kl2' / None
        modifier = int(m.group(5)) if m.group(5) else 0

        if count < 1 or count > 100 or sides < 1:
            return {"error": f"Out of range: {expression}"}

        rolls = [_roll_one(sides, explode) for _ in range(count)]
        kept = rolls
        if keep:
            n = max(1, min(int(keep[2:]) or 1, count))
            kept = sorted(rolls, reverse=(keep[1] == "h"))[:n]

        return {
            "expression": expression,
            "rolls": rolls,
            "kept": kept,
            "modifier": modifier,
            "total": sum(kept) + modifier,
            "sides": sides,
        }
    except (ValueError, IndexError):
        return {"error": f"Invalid dice expression: {expression}"}


if __name__ == "__main__":
    random.seed(1)
    assert roll_dice("1d20")["total"] in range(1, 21)
    assert roll_dice("1d6+4")["total"] in range(5, 11)
    assert roll_dice("1d100")["sides"] == 100
    # Ordem Paranormal pool: keep the single highest of the pool
    r = roll_dice("3d20kh1")
    assert len(r["kept"]) == 1 and r["kept"][0] == max(r["rolls"]), r
    # Attribute 0: 2d20 keep the lowest
    r = roll_dice("2d20kl1")
    assert len(r["kept"]) == 1 and r["kept"][0] == min(r["rolls"]), r
    # Cyberpunk exploding never falls below the die minimum
    assert roll_dice("1d10!")["total"] >= 1
    assert roll_dice("1d10!+7")["total"] >= 8
    # garbage in -> error, not a crash
    assert "error" in roll_dice("hello")
    print("dice OK")
