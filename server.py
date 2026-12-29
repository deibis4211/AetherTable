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
           POST /api/summarize-story      {"mode": "quick"|"book", "saveFiles": [...], "history": [...], "settings": {...}}
           GET  /api/sessions             list saved .json campaigns in saves/
           GET  /api/lore                 list saved .md lore/instruction presets in saves/
           GET  /api/lore/{filename}      read a saved .md preset
           POST /api/lore                 save a .md preset to saves/
    WS  /ws:  send {"type": "message", "content": "...", "aiRole": "dm",
                    "rpgSystem": "dnd5e", "settings": {...}}
              recv {"type": "text_response" | "transcription" | "audio_response" | "error"}
"""
import json
import re
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from aethertable.game_master import GameMasterAI, format_provider_error
from aethertable.providers import get_provider
from aethertable.prompts import get_system_prompt
from aethertable.dice import roll_dice
from aethertable import memory

load_dotenv()

LIVE_TAIL = 60          # turns kept verbatim in context
SUMMARIZE_CHUNK = 20    # fold the oldest N into a running summary on overflow
SAVES_DIR = Path(__file__).resolve().parent / "saves"
CURRENT_SAVE = SAVES_DIR / "current_campaign.json"


def _save_campaign_to_disk(ai_role: str, rpg_system: str, character: dict | None,
                           history: list, summary: str,
                           world_notes: str = "", dm_instructions: str = "") -> None:
    try:
        SAVES_DIR.mkdir(parents=True, exist_ok=True)
        payload = {
            "aiRole": ai_role.lower(),
            "rpgSystem": rpg_system,
            "character": character,
            "worldNotes": world_notes,
            "dmInstructions": dm_instructions,
            "history": history,
            "summary": summary,
            "updatedAt": datetime.now().isoformat(timespec="seconds"),
        }
        CURRENT_SAVE.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    except Exception as e:
        print(f"[save] failed to write disk backup: {e}", flush=True)


def _archive_current_save() -> str | None:
    try:
        if not CURRENT_SAVE.exists():
            return None
        SAVES_DIR.mkdir(parents=True, exist_ok=True)
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        dest = SAVES_DIR / f"campaign_{stamp}.json"
        CURRENT_SAVE.replace(dest)
        return dest.name
    except Exception as e:
        print(f"[save] failed to archive campaign: {e}", flush=True)
        return None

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


@app.get("/api/session")
async def get_saved_session():
    if not CURRENT_SAVE.exists():
        return {"session": None}
    try:
        return {"session": json.loads(CURRENT_SAVE.read_text(encoding="utf-8"))}
    except Exception as e:
        return {"session": None, "error": str(e)}


@app.post("/api/session/archive")
async def archive_saved_session():
    archived = _archive_current_save()
    return {"archived": archived}


def _safe_save_filename(raw: str) -> str | None:
    """Restrict campaign save filenames to safe basenames ending in .json."""
    base = Path(str(raw or "").strip()).name
    if not base or not base.lower().endswith(".json"):
        return None
    if not re.fullmatch(r"[a-zA-Z0-9_\-. ]+\.json", base):
        return None
    return base


@app.get("/api/sessions")
async def list_saved_sessions():
    """List all saved .json campaigns in saves/, ordered chronologically (oldest first, current last)."""
    if not SAVES_DIR.exists():
        return {"sessions": []}
    entries = []
    for p in SAVES_DIR.glob("*.json"):
        if not p.is_file():
            continue
        try:
            payload = json.loads(p.read_text(encoding="utf-8"))
            if not isinstance(payload, dict):
                continue
        except Exception:
            continue
        history = payload.get("history") if isinstance(payload.get("history"), list) else []
        character = payload.get("character") if isinstance(payload.get("character"), dict) else {}
        mtime = p.stat().st_mtime
        entries.append({
            "filename": p.name,
            "isCurrent": p.name == CURRENT_SAVE.name,
            "characterName": str(character.get("name") or "").strip(),
            "rpgSystem": str(payload.get("rpgSystem") or "dnd5e"),
            "turns": len([h for h in history if isinstance(h, dict) and h.get("content")]),
            "updatedAt": str(payload.get("updatedAt") or datetime.fromtimestamp(mtime).isoformat(timespec="seconds")),
            "_mtime": mtime,
        })
    # Chronological order so multi-act books flow Act I -> Act II -> current
    entries.sort(key=lambda e: (1 if e["isCurrent"] else 0, e["_mtime"]))
    for e in entries:
        e.pop("_mtime", None)
    return {"sessions": entries}


def _safe_lore_filename(raw: str) -> str:
    """Restrict lore preset filenames to safe basenames ending in .md."""
    base = Path(str(raw or "").strip()).name
    stem = base[:-3] if base.lower().endswith(".md") else base
    clean = re.sub(r"[^a-zA-Z0-9_\-. ]+", "_", stem).strip(" ._")
    if not clean:
        clean = "campaign_lore"
    return f"{clean}.md"


@app.get("/api/lore")
async def list_lore_presets():
    """List saved .md lore & DM instruction files in saves/."""
    if not SAVES_DIR.exists():
        return {"files": []}
    files = []
    for p in sorted(SAVES_DIR.glob("*.md"), key=lambda x: x.stat().st_mtime, reverse=True):
        if p.is_file():
            files.append({
                "filename": p.name,
                "updatedAt": datetime.fromtimestamp(p.stat().st_mtime).isoformat(timespec="seconds"),
            })
    return {"files": files}


@app.get("/api/lore/{filename}")
async def get_lore_preset(filename: str):
    """Read a saved .md lore & DM instruction file from saves/."""
    safe = _safe_lore_filename(filename)
    path = SAVES_DIR / safe
    if not path.is_file():
        return {"error": f"Lore file not found: {safe}"}
    try:
        return {"filename": safe, "content": path.read_text(encoding="utf-8")}
    except Exception as e:
        return {"error": str(e)}


@app.post("/api/lore")
async def save_lore_preset(request: dict):
    """Save a .md lore & DM instruction file to saves/."""
    content = str(request.get("content") or "")
    if not content.strip():
        return {"error": "Lore content is empty."}
    safe = _safe_lore_filename(request.get("filename") or "campaign_lore")
    try:
        SAVES_DIR.mkdir(parents=True, exist_ok=True)
        path = SAVES_DIR / safe
        path.write_text(content, encoding="utf-8")
        return {"filename": safe, "saved": True}
    except Exception as e:
        return {"error": str(e)}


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


def _format_transcript_lines(raw_history: list) -> list[str]:
    lines = []
    for h in raw_history:
        if not isinstance(h, dict):
            continue
        role = h.get("role")
        content = str(h.get("content") or h.get("text") or "").strip()
        if not content or role not in ("user", "ai", "assistant"):
            continue
        label = "PLAYER" if role == "user" else "NARRATOR"
        lines.append(f"{label}: {content}")
    return lines


@app.post("/api/summarize-story")
async def summarize_story_endpoint(request: dict):
    """Generate a standalone quick recap or chaptered book chronicle outside the DM chat.
    Accepts `saveFiles` (one or more .json files from saves/) to combine multiple campaigns/acts,
    or falls back to live `history` / `current_campaign.json`."""
    mode = "book" if request.get("mode") == "book" else "quick"
    save_files = request.get("saveFiles")
    raw_history = request.get("history") or []
    character = request.get("character")
    world_notes = (request.get("worldNotes") or "").strip()
    rpg_system = request.get("rpgSystem") or "dnd5e"

    transcript = ""
    if isinstance(save_files, list) and len(save_files) > 0:
        sections: list[str] = []
        notes_seen: list[str] = []
        for idx, raw_name in enumerate(save_files, start=1):
            safe = _safe_save_filename(raw_name)
            if not safe:
                continue
            path = SAVES_DIR / safe
            if not path.is_file():
                continue
            try:
                saved = json.loads(path.read_text(encoding="utf-8"))
                if not isinstance(saved, dict):
                    continue
            except Exception:
                continue
            lines = _format_transcript_lines(saved.get("history") or [])
            saved_summary = str(saved.get("summary") or "").strip()
            if not lines and not saved_summary:
                continue
            char_obj = saved.get("character") if isinstance(saved.get("character"), dict) else None
            if char_obj:
                character = char_obj
            if saved.get("rpgSystem"):
                rpg_system = saved.get("rpgSystem")
            wn = (saved.get("worldNotes") or "").strip()
            if wn and wn not in notes_seen:
                notes_seen.append(wn)
            char_label = (char_obj.get("name") if char_obj else "") or "Campaign"
            updated = saved.get("updatedAt") or ""
            header = f"=== CAMPAIGN PART {idx}: {safe} ({char_label}{f', {updated}' if updated else ''}) ==="
            body_parts = []
            if saved_summary:
                body_parts.append(f"EARLIER EVENTS SUMMARY:\n{saved_summary}")
            if lines:
                body_parts.append("\n\n".join(lines))
            sections.append(f"{header}\n\n" + "\n\n".join(body_parts))

        if notes_seen:
            world_notes = "\n\n---\n\n".join(notes_seen)
        transcript = "\n\n\n".join(sections)
    else:
        if not raw_history and CURRENT_SAVE.exists():
            try:
                saved = json.loads(CURRENT_SAVE.read_text(encoding="utf-8"))
                raw_history = saved.get("history") or []
                character = character or saved.get("character")
                world_notes = world_notes or (saved.get("worldNotes") or "").strip()
                rpg_system = request.get("rpgSystem") or saved.get("rpgSystem") or "dnd5e"
            except Exception:
                pass
        lines = _format_transcript_lines(raw_history)
        transcript = "\n\n".join(lines)

    if not transcript.strip():
        return {"error": "No story history found in the selected save(s)."}

    try:
        gm = engine_for(request.get("settings"))
        summary_text = await gm.recap_story(
            transcript=transcript,
            mode=mode,
            character_context=_character_context(character),
            world_notes=world_notes,
            rpg_system=rpg_system,
        )
        return {"mode": mode, "content": summary_text}
    except Exception as e:
        print(f"[recap] error ({mode}): {type(e).__name__}: {e}", flush=True)
        return {"error": format_provider_error(e)}


def _character_context(character: dict | None) -> str:
    if not character:
        return ""
    lines = [
        f"Name: {character.get('name')}",
        f"Class: {character.get('class')}",
        f"Race: {character.get('race')}",
        f"Stats: {character.get('stats')}",
    ]
    backstory = (character.get("backstory") or "").strip()
    if backstory:
        lines.append(f"Backstory: {backstory}")
    notes = (character.get("notes") or "").strip()
    if notes:
        lines.append(f"Extra Character Details (traits, gear, abilities, secrets): {notes}")
    return "\n".join(lines)


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    await websocket.accept()
    full_history: list = []   # complete verbatim transcript saved to disk (never truncated)
    live_history: list = []   # sliding window sent to the model (trimmed via LIVE_TAIL)
    summary: str = ""         # rolling long-term memory of turns aged out of live_history
    try:
        while True:
            try:
                data = json.loads(await websocket.receive_text())
            except json.JSONDecodeError:
                continue
            mtype = data.get("type")
            if mtype == "sync_history":
                raw_history = data.get("history") or []
                synced = [
                    {
                        "role": "assistant" if h.get("role") in ("ai", "assistant") else "user",
                        "content": str(h.get("content", "")),
                    }
                    for h in raw_history
                    if h.get("role") in ("user", "ai", "assistant") and h.get("content")
                ]
                full_history = list(synced)
                live_history = list(synced)
                summary = ""
                print(f"[ws] synced {len(full_history)} messages from client", flush=True)
                continue
            if mtype not in ("message", "audio_input"):
                continue

            settings = data.get("settings") or {}
            print(
                f"[ws] recv type={mtype} provider={settings.get('provider')!r} "
                f"model={settings.get('model')!r}",
                flush=True,
            )

            # Settings ride along with every message, so changing provider or key
            # mid-session just works — no reconnect, no server state to invalidate.
            try:
                gm = engine_for(settings)
            except Exception as e:
                print(f"[ws] engine error: {e}", flush=True)
                await websocket.send_json({"type": "error", "content": str(e)})
                continue

            ai_role = (data.get("aiRole") or "dm").upper()
            rpg_system = data.get("rpgSystem") or "dnd5e"
            is_muted = data.get("isMuted", True)
            world_notes = (data.get("worldNotes") or "").strip()
            dm_instructions = (data.get("dmInstructions") or "").strip()
            system_prompt = get_system_prompt(ai_role, _character_context(data.get("character")), rpg_system)
            if world_notes:
                system_prompt += (
                    "\n\nWORLD & CAMPAIGN LORE (canon established by the player — respect and weave into the story):\n"
                    f"{world_notes}"
                )
            if dm_instructions:
                system_prompt += (
                    "\n\nPLAYER INSTRUCTIONS FOR THE DM (follow strictly on every turn):\n"
                    f"{dm_instructions}"
                )
            if summary:
                system_prompt += f"\n\nSTORY SO FAR (your memory of this saga):\n{summary}"

            try:
                resolve_rolls = (ai_role == "DM")
                if mtype == "audio_input":
                    result = await gm.process_audio_input(
                        data.get("content"), system_prompt, live_history,
                        generate_audio=not is_muted, resolve_rolls=resolve_rolls,
                        raise_on_error=True,
                    )
                    user_text = result["transcription"]
                    response_text = result["response_text"]
                    audio_response = result["audio_response"]
                    await websocket.send_json({"type": "transcription", "content": user_text})
                else:
                    user_text = data.get("content", "")
                    response_text = await gm.generate(
                        user_text, system_prompt, live_history,
                        resolve_rolls=resolve_rolls, raise_on_error=True,
                    )
                    audio_response = await gm.text_to_speech_b64(response_text) if not is_muted else ""

                turn_user = {"role": "user", "content": user_text}
                turn_ai = {"role": "assistant", "content": response_text}
                full_history.append(turn_user)
                full_history.append(turn_ai)
                live_history.append(turn_user)
                live_history.append(turn_ai)
                dropped = memory.take_overflow(live_history, LIVE_TAIL, SUMMARIZE_CHUNK)
                if dropped:
                    summary = await gm.summarize(summary, memory.format_turns(dropped))

                _save_campaign_to_disk(
                    ai_role, rpg_system, data.get("character"), full_history, summary,
                    world_notes=world_notes, dm_instructions=dm_instructions,
                )
                print(f"[ws] sent text_response ({len(response_text)} chars)", flush=True)
                await websocket.send_json({"type": "text_response", "content": response_text})
                if audio_response:
                    await websocket.send_json({"type": "audio_response", "content": audio_response})
            except Exception as e:
                print(f"[ws] turn error: {type(e).__name__}: {e}", flush=True)
                await websocket.send_json({"type": "error", "content": format_provider_error(e)})
    except WebSocketDisconnect:
        print("[ws] client disconnected", flush=True)
