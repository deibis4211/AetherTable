# 🎲 AetherTable

**An open-source AI Game Master you can self-host — and run 100% locally.**

The model narrates; a *real* RNG rolls the dice. Play five real tabletop RPG
systems by text or voice with an AI Dungeon Master — or let the AI pull up a chair
at *your* table as a player.

![Python](https://img.shields.io/badge/python-3.10+-blue) ![License](https://img.shields.io/badge/license-MIT-green) ![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)

---

## Why AetherTable

- **🎲 The AI can't cheat the dice.** The model never invents a number. When a roll
  is needed it emits a tag — `[[ROLL:1d20+5]]` — and the *server* rolls with a real
  RNG, then substitutes the result. The die is honest by construction.
- **📖 Five real systems, real math.** Dungeons & Dragons 5e · Pathfinder 2e ·
  Call of Cthulhu 7e · Cyberpunk RED · Ordem Paranormal — each with its authentic
  resolution (roll-under percentile, exploding d10s, keep-highest attribute pools),
  not a generic "roll a d20."
- **🖥️ Runs on your machine.** Point it at **Ollama** or **LM Studio** and it plays
  fully offline — no API bill, nothing leaves the box. Prefer the cloud? Gemini and
  OpenAI-compatible endpoints work too.
- **🎭 DM *or* player.** The AI can run the world, or join your party and play one
  character — declaring actions and waiting on the DM like everyone else.
- **🧠 Remembers long sagas.** A live window keeps recent turns verbatim; older turns
  are folded into a rolling summary instead of being forgotten.
- **🔊 Voice-native (optional).** Speak to your DM and hear it reply (via Gemini +
  gTTS). Muted text play is the default.
- **✅ Ships with evals.** A tiny harness scores whether a model keeps the dice
  contract and stays in character — so you can measure a local 7B against a frontier
  model.

## Quickstart — local & free

```bash
git clone https://github.com/IPedrax/AetherTable
cd AetherTable
pip install -r requirements.txt
cp .env.example .env            # ships with LLM_PROVIDER=ollama

# spin up a local model
ollama serve
ollama pull llama3.1

python play.py                  # play in your terminal
```

Prefer the cloud? Set `LLM_PROVIDER=gemini` and `GOOGLE_API_KEY` in `.env` (this also
unlocks voice input).

## Providers

| `LLM_PROVIDER` | Backend | Notes |
|---|---|---|
| `ollama` | [Ollama](https://ollama.com) (local) | free, offline, default |
| `lmstudio` | [LM Studio](https://lmstudio.ai) (local) | free, offline |
| `gemini` | Google Gemini (cloud) | also enables voice input |
| `openai` | OpenAI / any compatible endpoint | cloud or proxy |

Ollama and LM Studio both speak the OpenAI API, so one small provider class covers
every local and cloud backend. Adding another is a ~20-line class in
[`aethertable/providers.py`](aethertable/providers.py).

## Play

```bash
python play.py                     # AI Dungeon Master, D&D 5e
python play.py --system cyberpunk  # dnd5e | pathfinder | coc | enigma | cyberpunk
python play.py --role player       # flip it: the AI joins your party, you DM
```

## How the dice stay honest

Most "AI DM" toys let the model type "you rolled a 17" — which means the model
decides the outcome. AetherTable doesn't. The prompt forbids inventing numbers; to
roll, the model must emit a tag like `[[ROLL:1d20+5]]`. The server intercepts it,
rolls with a real RNG in [`aethertable/dice.py`](aethertable/dice.py), and replaces
the tag with `[1d20+5 -> 17]`. Because the contract is plain text, it works on
*any* model — no provider-specific function-calling to maintain.

The dice engine covers every supported mechanic in one parser:

| Expression | Meaning | System |
|---|---|---|
| `1d20+5` | flat modifier | D&D / Pathfinder |
| `1d100` | roll-under percentile | Call of Cthulhu |
| `1d10!+7` | exploding die | Cyberpunk RED |
| `3d20kh1` | keep highest of a pool | Ordem Paranormal |

## Web server (optional)

```bash
uvicorn server:app --reload
```

REST + WebSocket, **no accounts, no quotas, no database** — the self-host reference.
Send `{"type":"message","content":"I open the door","rpgSystem":"coc"}` to `/ws` and
stream back narration (and audio, if unmuted). Wrap it with your own auth and storage
to build a product; the core deliberately ships without them.

## Evals

```bash
python -m aethertable.evals selftest   # offline scorer self-check, no network
python -m aethertable.evals            # live run against your configured provider
```

The live run reports **dice-tag compliance** and **stayed-in-character** rates — a
quick way to see how playable a given local model actually is.

## Architecture

```
aethertable/
  providers.py    swappable LLM backends (Gemini, OpenAI-compatible: Ollama/LM Studio/OpenAI)
  game_master.py  the narrative brain — provider-agnostic
  prompts.py      DM/Player instructions + the 5 game systems
  dice.py         deterministic dice (pure, self-tested)
  memory.py       rolling-window + summary memory (pure, self-tested)
  evals.py        behavioral evals for the dice + character contracts
play.py           terminal client (zero-setup demo)
server.py         optional FastAPI WebSocket + REST server
```

The pure modules self-test with no network:

```bash
python -m aethertable.dice     # -> dice OK
python -m aethertable.memory   # -> memory OK
```

## Roadmap — good first issues

- [ ] React reference web UI
- [ ] Local voice input via Whisper (STT for Ollama/LM Studio)
- [ ] More systems: Blades in the Dark, Mothership, FATE
- [ ] Token streaming over the WebSocket
- [ ] Optional SQLite persistence adapter for the server

Contributions welcome — pick one, open a PR.

## License

MIT © 2026 Pedro Medeiros

---

Built by **Pedro Medeiros** — science-fiction author & AI engineer.
Portfolio → [ipedrax.com.br](https://ipedrax.com.br) · Novel → *The Harvest of Minds*
