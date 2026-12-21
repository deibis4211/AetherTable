"""GameMasterAI — the narrative brain, provider-agnostic.

Cognition is delegated to a Provider (see providers.py): Gemini, Ollama, LM Studio,
or any OpenAI-compatible endpoint. Dice stay deterministic and server-side via the
[[ROLL:expr]] tag protocol, so the model narrates but never invents the number.

Text-to-speech uses gTTS (no key, no cost) and is optional; speech-to-text is a
provider capability (only Gemini supports it here).
"""
import asyncio
import io
import json
import re

from .dice import roll_dice
from .providers import get_provider

_ROLL_RE = re.compile(r"\[\[ROLL:(.*?)\]\]")
_NON_RETRYABLE_RE = re.compile(
    r"\b(400|401|403|404|429)\b|ResourceExhausted|NotFound|PermissionDenied|Unauthenticated|InvalidArgument|quota",
    re.IGNORECASE,
)


def format_provider_error(err: Exception) -> str:
    """Turn verbose SDK exceptions into a concise, player-readable message."""
    msg = str(err)
    code_match = re.search(r"\b(400|401|403|404|429|503|504)\b", msg)
    code = code_match.group(1) if code_match else ""
    if code == "429" or "ResourceExhausted" in type(err).__name__ or "quota" in msg.lower():
        delay_m = re.search(r"retry in (\d+(?:\.\d+)?)s", msg, re.IGNORECASE)
        wait_hint = f" Wait ~{int(float(delay_m.group(1)) + 1)}s and try again." if delay_m else " Wait a moment and try again."
        return f"API rate limit / quota reached (429).{wait_hint}"
    if code in ("503", "504") or "ServiceUnavailable" in type(err).__name__ or "DeadlineExceeded" in type(err).__name__:
        return f"Model temporarily overloaded or timed out ({code or type(err).__name__}). Try again in a few seconds."
    if code == "404" or "NotFound" in type(err).__name__:
        return "Model not found (404). Check the Model name in Engine Settings."
    if code in ("401", "403") or "PermissionDenied" in type(err).__name__:
        return f"Authentication error ({code or type(err).__name__}). Check your API key in Engine Settings."
    short = msg.splitlines()[0].strip() if msg else type(err).__name__
    return f"{type(err).__name__}: {short[:260]}"
_ROLL_REMINDER = (
    "\n\n[SYSTEM REMINDER: To roll dice you MUST output the tag [[ROLL:expression]] "
    "(e.g. [[ROLL:1d20+5]]) and STOP your response right after the tag so the server "
    "can roll and show you the real number. Never invent, predict, or narrate the "
    "outcome of a roll before seeing its real result.]"
)


def _replace_roll(match: re.Match) -> str:
    expression = match.group(1)
    try:
        result = roll_dice(expression)
        return f"[{expression} -> {result['total']}]"
    except Exception:
        return f"[Roll Error: {expression}]"


def _strip_fences(text: str) -> str:
    """Local models often wrap JSON in ```json ... ``` — peel it before parsing."""
    t = text.strip()
    if t.startswith("```"):
        t = re.sub(r"^```[a-zA-Z]*\n?", "", t)
        t = re.sub(r"\n?```$", "", t)
    return t.strip()


class GameMasterAI:
    def __init__(self, provider=None):
        # Pass a provider to inject one; otherwise build from $LLM_PROVIDER.
        self.provider = provider or get_provider()

    async def _complete(self, system: str, history: list, user: str,
                        retries: int = 1, timeout: float | None = None) -> str:
        """One model call with a single calm retry for transient glitches (e.g. 503).
        Never retries quota (429), missing model (404), or auth errors — fail fast instead."""
        attempt = 0
        while True:
            try:
                if timeout is not None:
                    return await self.provider.complete(system, history, user, timeout=timeout)
                return await self.provider.complete(system, history, user)
            except Exception as e:
                detail = f"{type(e).__name__}: {e}"
                attempt += 1
                if attempt > retries or _NON_RETRYABLE_RE.search(detail):
                    raise
                print(f"[gm] retry {attempt} in 3s: {format_provider_error(e)}", flush=True)
                await asyncio.sleep(3)

    async def generate(self, prompt: str, system_instruction: str,
                       history: list | None = None, resolve_rolls: bool = True,
                       raise_on_error: bool = False) -> str:
        """One turn of narration. The model may emit [[ROLL:expr]]; we resolve it
        server-side so the die is real. `history` is [{"role", "content"}]."""
        history = history or []
        try:
            text = await self._complete(system_instruction, history, prompt + _ROLL_REMINDER)
        except Exception as e:
            if raise_on_error:
                raise
            return f"(The aether flickers — {format_provider_error(e)})"
        raw = text.strip()
        matches = list(_ROLL_RE.finditer(raw))

        if resolve_rolls and matches:
            # Discard anything the model pre-wrote after the last [[ROLL:...]] tag
            # before seeing the real die result — this prevents both pre-hallucinated
            # outcomes and duplicated paragraphs when we ask for the real outcome.
            prefix = raw[:matches[-1].end()].strip()
            resolved = _ROLL_RE.sub(_replace_roll, prefix)
            followup_history = list(history) + [
                {"role": "user", "content": prompt},
                {"role": "assistant", "content": resolved},
            ]
            followup_prompt = (
                "[SYSTEM: The server has rolled the dice and filled in the exact results "
                "shown in brackets at the end of your previous message (e.g. [1d20+2 -> 14]). "
                "Continue directly from that roll and narrate the immediate outcome and "
                "consequences based on those exact numbers, in the same language. "
                "Do NOT repeat any earlier narration or re-roll the same check.]"
            )
            try:
                outcome = await self._complete(system_instruction, followup_history, followup_prompt)
                outcome = _ROLL_RE.sub(_replace_roll, outcome.strip())
                if outcome:
                    resolved = f"{resolved}\n\n{outcome}"
            except Exception as e:
                print(f"[gm] roll follow-up failed: {e}", flush=True)
            return resolved

        return _ROLL_RE.sub(_replace_roll, raw)

    async def summarize(self, prior_summary: str, new_events: str) -> str:
        """Fold events aging out of the live window into the running saga memory.
        Returns the prior summary unchanged on failure — never lose memory."""
        prompt = (
            "You maintain a running memory of an ongoing tabletop RPG saga. "
            "Rewrite the summary so it absorbs the new events. Keep it under 200 words, "
            "third person, concrete: who the player is, key NPCs, current goal, location, "
            "unresolved threads, notable items. Drop dice minutiae.\n\n"
            f"CURRENT SUMMARY:\n{prior_summary or '(none yet)'}\n\n"
            f"NEW EVENTS:\n{new_events}\n\n"
            "Return only the updated summary."
        )
        try:
            text = await self._complete("You compress RPG story state into a tight running summary.", [], prompt)
            return text.strip() or prior_summary
        except Exception:
            return prior_summary

    async def recap_story(
        self,
        transcript: str,
        mode: str = "quick",
        character_context: str = "",
        world_notes: str = "",
        rpg_system: str = "dnd5e",
    ) -> str:
        """Generate a standalone story recap outside the DM chat — either a fast
        structured recap ('quick') or a full literary book divided into chapters ('book')."""
        context_parts = [f"RPG System: {rpg_system}"]
        if character_context.strip():
            context_parts.append(f"CHARACTER SHEET:\n{character_context.strip()}")
        if world_notes.strip():
            context_parts.append(f"WORLD & LORE:\n{world_notes.strip()}")
        context_block = "\n\n".join(context_parts)

        if mode == "book":
            system = (
                "You are an acclaimed fantasy and tabletop RPG novelist. "
                "Your task is to adapt a campaign session transcript into a complete, "
                "vivid, literary chronicle structured like a book divided into titled chapters. "
                "Write strictly in the SAME LANGUAGE as the campaign transcript. "
                "Never include raw dice rolls, game mechanics, or meta-commentary — weave "
                "successes, mishaps, and narrow escapes naturally into the prose. "
                "Stay faithful to every major event, character, twist, and relationship in the transcript."
            )
            prompt = (
                f"{context_block}\n\n"
                "CAMPAIGN TRANSCRIPT:\n"
                f"{transcript}\n\n"
                "Write the full story of this campaign so far as a literary book divided into "
                "chapters (use Markdown: `# Book Title` and `## Chapter I — Title`, etc.). "
                "Cover the entire arc from the opening scene to the latest event without skipping "
                "key action beats, dialogue highlights, or emotional moments. "
                "Write in the exact same language as the transcript."
            )
        else:
            system = (
                "You are an expert tabletop RPG chronicler. "
                "Your task is to produce a crisp, well-structured recap of everything that "
                "has happened in the campaign so far, useful both for catching up and for "
                "carrying lore into a new act or campaign. "
                "Write strictly in the SAME LANGUAGE as the campaign transcript. "
                "Drop raw dice notation and keep facts accurate to the transcript."
            )
            prompt = (
                f"{context_block}\n\n"
                "CAMPAIGN TRANSCRIPT:\n"
                f"{transcript}\n\n"
                "Write a concise, clear Markdown recap with these sections (translated into the "
                "same language as the transcript):\n"
                "1. **Summary of Events** (chronological bullet points covering all key scenes and action)\n"
                "2. **Allies, NPCs & Factions** (who they are and current status/relationships)\n"
                "3. **Character Status, Gear & Resources** (notable items gained/lost, wounds, contacts)\n"
                "4. **Open Threads & Next Objectives** (unresolved mysteries, threats, and goals)\n"
                "Return only the Markdown recap."
            )

        # Long-form book generation across one or multiple acts legitimately takes
        # more than 90s; give it a generous timeout (8 min for book, 3 min for quick).
        req_timeout = 480 if mode == "book" else 180
        req_retries = 0 if mode == "book" else 1
        return (await self._complete(system, [], prompt, retries=req_retries, timeout=req_timeout)).strip()

    async def generate_character(self, system: str, classes: list = None,
                                 races: list = None, stats_definition: list = None) -> dict:
        class_instruction = f"- class: Choose strictly one from this list: {classes}" if classes else "- class: A suitable class."
        race_instruction = f"- race: Choose strictly one from this list: {races}" if races else "- race: A suitable race."
        stats_instruction = ""
        if stats_definition:
            stats_instruction = "STATS LIMITS (strictly adhere):"
            for stat in stats_definition:
                stats_instruction += f"\n  - {stat['id']}: Min {stat['min']}, Max {stat['max']}"

        prompt = f"""Generate a unique, creative level 1 character for the RPG system: {system}.
Return ONLY a JSON object (no markdown fences) with these fields:
- name: a unique fantasy name.
{class_instruction}
{race_instruction}
- stats: a dictionary of stats appropriate for the system (e.g. {{"str": 16, "dex": 12}}).
- backstory: a short, 2-sentence backstory.

{stats_instruction}

Assign the highest stats to the attributes most important for the chosen class
(Fighter/Barbarian: STR & CON; Rogue/Ranger: DEX; Wizard: INT; Cleric/Druid: WIS;
Bard/Sorcerer/Warlock: CHA). Primary stat around 15-17."""

        try:
            raw = await self._complete(
                "You are a creative helper for RPG character generation. Return only valid JSON.", [], prompt
            )
            return json.loads(_strip_fences(raw))
        except Exception as e:
            # Say why. A silent stub hero is indistinguishable from a wrong API key
            # or a local model server that isn't running — the two things that
            # actually go wrong when someone brings their own backend.
            print(f"Character generation failed: {e}")
            return {
                "error": f"{type(e).__name__}: {e}",
                "name": "Unknown Hero",
                "class": "Warrior",
                "race": "Human",
                "stats": {"str": 10, "dex": 10},
                "backstory": "A mysterious figure emerged from the mist.",
            }

    async def transcribe(self, audio_base64: str) -> str:
        if not getattr(self.provider, "supports_audio", False):
            return "(voice input needs an audio-capable provider, e.g. LLM_PROVIDER=gemini)"
        try:
            return await self.provider.transcribe(audio_base64)
        except Exception as e:
            print(f"STT error: {e}")
            return "(unintelligible)"

    async def process_audio_input(self, audio_base64: str, system_instruction: str,
                                  history: list, generate_audio: bool = True,
                                  resolve_rolls: bool = True,
                                  raise_on_error: bool = False) -> dict:
        transcription = await self.transcribe(audio_base64)
        response_text = await self.generate(
            transcription, system_instruction, history,
            resolve_rolls=resolve_rolls, raise_on_error=raise_on_error,
        )
        audio_response = await self.text_to_speech_b64(response_text) if generate_audio else ""
        return {
            "transcription": transcription,
            "response_text": response_text,
            "audio_response": audio_response,
        }

    async def text_to_speech_b64(self, text: str) -> str:
        """Base64 MP3 of `text` via gTTS. Optional — returns "" if gTTS isn't
        installed or the call fails, so voice is a bonus, never a hard dependency."""
        import asyncio
        import base64
        try:
            from gtts import gTTS
        except ImportError:
            return ""
        try:
            tts = gTTS(text=text, lang="en")
            fp = io.BytesIO()
            await asyncio.to_thread(tts.write_to_fp, fp)
            fp.seek(0)
            return base64.b64encode(fp.read()).decode("utf-8")
        except Exception as e:
            print(f"TTS error: {e}")
            return ""
