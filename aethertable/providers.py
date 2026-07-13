"""Pluggable LLM backends. The engine asks a provider for exactly one thing:
turn (system, history, user) into narration text. Two providers cover the field.

  GeminiProvider        Google Gemini, cloud.                 LLM_PROVIDER=gemini
  OpenAICompatProvider  any OpenAI /v1 chat endpoint:         LLM_PROVIDER=ollama | lmstudio | openai
                        Ollama and LM Studio both serve this locally, so the same
                        class runs your model on your own machine — no API bill,
                        nothing leaves the box.

History is provider-neutral — [{"role": "user"|"assistant", "content": str}] — and
each provider translates it to its own wire format. Dice are NOT a model feature:
the model emits a [[ROLL:expr]] tag and the server rolls with a real RNG (dice.py),
so there is no per-provider tool-calling to maintain and a local 7B plays by the
same rules as a frontier model.

Add a provider by writing a class with `complete()` (and optionally `transcribe()`
+ `supports_audio = True`) and wiring it into get_provider().
"""
import os

DEFAULT_PROVIDER = "gemini"

# Presets so LLM_PROVIDER=ollama / lmstudio "just work" with a local server running.
# (base_url_env, base_url_default, local_key, model_env, model_default) — Ollama &
# LM Studio accept any api_key; only cloud OpenAI needs a real one.
_PRESETS = {
    "ollama":   ("OLLAMA_BASE_URL",   "http://localhost:11434/v1", "ollama",    "OLLAMA_MODEL",   "llama3.1"),
    "lmstudio": ("LMSTUDIO_BASE_URL", "http://localhost:1234/v1",  "lm-studio", "LMSTUDIO_MODEL", "local-model"),
    "openai":   ("OPENAI_BASE_URL",   "https://api.openai.com/v1", None,        "OPENAI_MODEL",   "gpt-4o-mini"),
}


class GeminiProvider:
    """Google Gemini via google-generativeai. Cloud, and the only provider here
    that also transcribes audio (used for voice input)."""
    name = "gemini"
    supports_audio = True

    def __init__(self):
        import google.generativeai as genai  # lazy: only imported when selected
        key = os.getenv("GOOGLE_API_KEY")
        if not key:
            raise RuntimeError("GOOGLE_API_KEY is not set (LLM_PROVIDER=gemini).")
        genai.configure(api_key=key)
        self._genai = genai
        self.model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")

    def _contents(self, history: list) -> list:
        # Gemini uses role "model" for the assistant and wraps text in `parts`.
        return [
            {"role": "model" if h["role"] == "assistant" else "user", "parts": [h["content"]]}
            for h in history
        ]

    async def complete(self, system: str, history: list, user: str) -> str:
        import asyncio
        model = self._genai.GenerativeModel(self.model, system_instruction=system)
        contents = self._contents(history) + [{"role": "user", "parts": [user]}]
        resp = await asyncio.to_thread(model.generate_content, contents)
        return (resp.text or "").strip()

    async def transcribe(self, audio_base64: str) -> str:
        import asyncio
        import base64
        audio = base64.b64decode(audio_base64)
        model = self._genai.GenerativeModel(self.model)
        resp = await asyncio.to_thread(
            model.generate_content,
            ["Transcribe the following audio exactly. Do not add any commentary.",
             {"mime_type": "audio/webm", "data": audio}],
        )
        return (resp.text or "").strip()


class OpenAICompatProvider:
    """Any OpenAI-compatible /v1/chat/completions endpoint — Ollama, LM Studio,
    OpenAI itself, or a proxy. One class, base_url picks the target."""
    supports_audio = False  # local text models don't do STT; voice input needs Gemini

    def __init__(self, preset: str):
        from openai import OpenAI  # lazy: only imported when selected
        url_env, url_default, local_key, model_env, model_default = _PRESETS[preset]
        base_url = os.getenv(url_env, url_default)
        # Cloud OpenAI needs a real key; local servers accept any non-empty string.
        api_key = local_key or os.getenv("OPENAI_API_KEY")
        if not api_key:
            raise RuntimeError(f"OPENAI_API_KEY is not set (LLM_PROVIDER={preset}).")
        self.name = preset
        self.model = os.getenv(model_env, model_default)
        self._client = OpenAI(base_url=base_url, api_key=api_key)

    async def complete(self, system: str, history: list, user: str) -> str:
        import asyncio
        messages = [{"role": "system", "content": system}]
        messages += [{"role": h["role"], "content": h["content"]} for h in history]
        messages.append({"role": "user", "content": user})
        resp = await asyncio.to_thread(
            self._client.chat.completions.create, model=self.model, messages=messages
        )
        return (resp.choices[0].message.content or "").strip()


def get_provider(name: str | None = None):
    """Build the provider named by `name` or $LLM_PROVIDER (default: gemini)."""
    name = (name or os.getenv("LLM_PROVIDER", DEFAULT_PROVIDER)).lower()
    if name == "gemini":
        return GeminiProvider()
    if name in _PRESETS:
        return OpenAICompatProvider(name)
    raise RuntimeError(f"Unknown LLM_PROVIDER={name!r}. Use one of: gemini, ollama, lmstudio, openai.")
