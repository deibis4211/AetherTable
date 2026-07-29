"""Web server — the same engine over HTTP + WebSocket, with NO accounts, NO quotas,
NO database, and NO API key of its own. Conversation history lives in memory for the
life of each WebSocket connection.

    uvicorn server:app --reload      # backend
    cd web && npm run dev            # the React UI (talks to :8000)

Bring-your-own-key: the player picks a provider and pastes a key in the browser; the
UI sends it as `settings` with every request, and it is used to build the provider for
that turn and nothing else — never written to disk, never logged. Leave `settings` out
and the server falls back to .env, which is what play.py and the CLI evals use.

    REST:  POST /api/roll/1d20+5
           POST /api/generate-character   {"system": "dnd5e", "settings": {...}}
    WS  /ws:  send {"type": "message", "content": "...", "aiRole": "dm",
                    "rpgSystem": "dnd5e", "settings": {...}}
              recv {"type": "text_response" | "transcription" | "audio_response" | "error"}
"""
import json
from functools import lru_cache

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from aethertable.game_master import GameMasterAI
from aethertable.providers import get_provider
from aethertable.prompts import get_system_prompt
from aethertable.dice import roll_dice
from aethertable import memory

load_dotenv()

LIVE_TAIL = 60          # turns kept verbatim in context
SUMMARIZE_CHUNK = 20    # fold the oldest N into a running summary on overflow

app = FastAPI(title="AetherTable")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)


@lru_cache(maxsize=8)
def _engine(provider: str, api_key: str, model: str, base_url: str) -> GameMasterAI:
    """One engine per distinct credential set. Cached so we reuse the HTTP client
    across turns; bounded so a public instance can't grow an unlimited key table."""
    return GameMasterAI(get_provider(provider or None, api_key or None,
                                     model or None, base_url or None))


def engine_for(settings: dict | None) -> GameMasterAI:
    """Build (or reuse) the engine for this client's settings. Raises RuntimeError
    with a player-readable message when the provider can't be constructed."""
    s = settings or {}
    return _engine(s.get("provider", ""), s.get("apiKey", ""),
                   s.get("model", ""), s.get("baseUrl", ""))


@app.get("/")
async def root():
    return {"message": "AetherTable engine is running"}


@app.post("/api/roll/{dice}")
async def roll(dice: str):
    return roll_dice(dice)


@app.post("/api/generate-character")
async def generate_character_endpoint(request: dict):
    try:
        gm = engine_for(request.get("settings"))
    except Exception as e:
        return {"error": str(e)}
    return await gm.generate_character(
        request.get("system", "dnd5e"),
        request.get("classes"), request.get("races"), request.get("stats"),
    )


def _character_context(character: dict | None) -> str:
    if not character:
        return ""
    return (
        f"Name: {character.get('name')}\n"
        f"Class: {character.get('class')}\n"
        f"Race: {character.get('race')}\n"
        f"Stats: {character.get('stats')}"
    )


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    history: list = []   # [{"role", "content"}]
    summary: str = ""    # rolling long-term memory of the saga
    try:
        while True:
            try:
                data = json.loads(await websocket.receive_text())
            except json.JSONDecodeError:
                continue
            mtype = data.get("type")
            if mtype not in ("message", "audio_input"):
                continue

            # Settings ride along with every message, so changing provider or key
            # mid-session just works — no reconnect, no server state to invalidate.
            try:
                gm = engine_for(data.get("settings"))
            except Exception as e:
                await websocket.send_json({"type": "error", "content": str(e)})
                continue

            ai_role = data.get("aiRole", "dm").upper()
            rpg_system = data.get("rpgSystem", "dnd5e")
            is_muted = data.get("isMuted", True)
            system_prompt = get_system_prompt(ai_role, _character_context(data.get("character")), rpg_system)
            if summary:
                system_prompt += f"\n\nSTORY SO FAR (your memory of this saga):\n{summary}"

            if mtype == "audio_input":
                result = await gm.process_audio_input(
                    data.get("content"), system_prompt, history, generate_audio=not is_muted
                )
                user_text = result["transcription"]
                response_text = result["response_text"]
                audio_response = result["audio_response"]
                await websocket.send_json({"type": "transcription", "content": user_text})
            else:
                user_text = data.get("content", "")
                response_text = await gm.generate(user_text, system_prompt, history)
                audio_response = await gm.text_to_speech_b64(response_text) if not is_muted else ""

            history.append({"role": "user", "content": user_text})
            history.append({"role": "assistant", "content": response_text})
            dropped = memory.take_overflow(history, LIVE_TAIL, SUMMARIZE_CHUNK)
            if dropped:
                summary = await gm.summarize(summary, memory.format_turns(dropped))

            await websocket.send_json({"type": "text_response", "content": response_text})
            if audio_response:
                await websocket.send_json({"type": "audio_response", "content": audio_response})
    except WebSocketDisconnect:
        pass
