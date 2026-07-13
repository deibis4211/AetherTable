"""Play AetherTable in your terminal — the zero-setup demo.

    python play.py                      # the AI is the DM, you play (D&D 5e)
    python play.py --system cyberpunk   # dnd5e | pathfinder | coc | enigma | cyberpunk
    python play.py --role player        # flip it: the AI joins your party, you DM

Set LLM_PROVIDER in .env first (gemini | ollama | lmstudio | openai). With Ollama
or LM Studio running locally it costs nothing and never leaves your machine.
Type 'quit' to leave.
"""
import argparse
import asyncio

from dotenv import load_dotenv

from aethertable.prompts import get_system_prompt, SYSTEM_RULES
from aethertable.game_master import GameMasterAI


async def main():
    parser = argparse.ArgumentParser(description="Play a tabletop RPG with an AI game master.")
    parser.add_argument("--system", default="dnd5e", choices=list(SYSTEM_RULES),
                        help="game system (default: dnd5e)")
    parser.add_argument("--role", default="dm", choices=["dm", "player"],
                        help="'dm' = AI runs the world (default); 'player' = AI joins your party")
    args = parser.parse_args()

    load_dotenv()
    try:
        gm = GameMasterAI()
    except Exception as e:
        raise SystemExit(f"Could not start a model provider: {e}\n"
                         f"Check LLM_PROVIDER and the matching keys in your .env.")

    mode = "DM" if args.role == "dm" else "PLAYER"
    system_prompt = get_system_prompt(mode, "", args.system)
    history = []  # [{"role", "content"}]

    rules = SYSTEM_RULES[args.system]
    ai_is = "the Dungeon Master" if mode == "DM" else "a fellow player"
    print(f"\n=== AetherTable — {rules['name']} ===")
    print(f"Provider: {getattr(gm.provider, 'name', '?')} / {getattr(gm.provider, 'model', '?')}")
    print(f"The AI is {ai_is}. Type your action, or 'quit' to leave.\n")

    # Kick things off so the DM sets a scene without the player typing first.
    opener = ("Begin the session: set the opening scene and hook me in." if mode == "DM"
              else "Introduce yourself to the party as we meet at the tavern.")
    reply = await gm.generate(opener, system_prompt, history)
    history += [{"role": "user", "content": opener}, {"role": "assistant", "content": reply}]
    print(f"{reply}\n")

    while True:
        try:
            user = input("> ").strip()
        except (EOFError, KeyboardInterrupt):
            print("\nFarewell, traveler.")
            return
        if user.lower() in ("quit", "exit"):
            print("Farewell, traveler.")
            return
        if not user:
            continue
        reply = await gm.generate(user, system_prompt, history)
        history += [{"role": "user", "content": user}, {"role": "assistant", "content": reply}]
        print(f"\n{reply}\n")


if __name__ == "__main__":
    asyncio.run(main())
