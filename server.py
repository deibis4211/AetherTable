"""Optional web server — the same engine over HTTP + WebSocket, with NO accounts,
NO quotas, NO database. Conversation history lives in memory for the life of each
WebSocket connection.

    uvicorn server:app --reload          # then connect a WS client to ws://localhost:8000/ws

    REST:  POST /api/roll/1d20+5
           POST /api/generate-character   {"system": "dnd5e"}
    WS  /ws:  send {"type": "message", "content": "...", "aiRole": "dm", "rpgSystem": "dnd5e"}
              recv {"type": "text_response", "content": "..."}

This is the self-host reference. Bring your own persistence/auth to turn it into a
product — the OSS core deliberately ships without them.
"""
import json

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from aethertable.game_master import GameMasterAI
from aethertable.prompts import get_system_prompt
from aethertable.dice import roll_dice
from aethertable import memory

load_dotenv()
gm = GameMasterAI()

LIVE_TAIL = 60          # turns kept verbatim in context
SUMMARIZE_CHUNK = 20    # fold the oldest N into a running summary on overflow

app = FastAPI(title="AetherTable")
app.add_middleware(
    CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"],
)


@app.get("/")
async def root():
    return {"message": "AetherTable engine is running"}


@app.post("/api/roll/{dice}")
async def roll(dice: str):
    return roll_dice(dice)


@app.post("/api/generate-character")
async def generate_character_endpoint(request: dict):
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
