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

Credentials resolve explicit argument -> environment -> default, so the terminal
client reads them from .env while the web UI passes the key the player typed in
the browser (see server.py) — the server never needs a key of its own.
"""
import os

DEFAULT_PROVIDER = "gemini"

# Presets so LLM_PROVIDER=ollama / lmstudio "just work" with a local server running.
# (base_url_env, base_url_default, local_key, model_env, model_default) — Ollama &
# LM Studio accept any api_key; only cloud OpenAI needs a real one.
_PRESETS = {
    "ollama":   ("OLLAMA_BASE_URL",   "http://localhost:11434/v1", "ollama",    "OLLAMA_MODEL",   "IPedrax/firefly-v5"),
    "lmstudio": ("LMSTUDIO_BASE_URL", "http://localhost:1234/v1",  "lm-studio", "LMSTUDIO_MODEL", "local-model"),
    "openai":   ("OPENAI_BASE_URL",   "https://api.openai.com/v1", None,        "OPENAI_MODEL",   "gpt-4o-mini"),
}


class GeminiProvider:
    """Google Gemini via google-generativeai. Cloud, and the only provider here
    that also transcribes audio (used for voice input)."""
    name = "gemini"
    supports_audio = True

    def __init__(self, api_key: str | None = None, model: str | None = None):
        import google.generativeai as genai  # lazy: only imported when selected
        key = api_key or os.getenv("GOOGLE_API_KEY")
        if not key:
            raise RuntimeError("No Gemini API key — set GOOGLE_API_KEY, or enter one in the web UI.")
        self._genai = genai
        self._key = key
        resolved_model = model or os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
        if resolved_model == "gemini-2.5-flash":
            resolved_model = "gemini-3.5-flash-lite"
        self.model = resolved_model
        self._configure()

    def _configure(self):
        # google-generativeai keys the client globally, so re-assert ours before each
        # call — otherwise a second player's key would hijack the first player's.
        # ponytail: still racy under *simultaneous* calls with different keys; move to
        # the google-genai SDK (per-client key) if you ever serve more than a table.
        self._genai.configure(api_key=self._key)

    def _contents(self, history: list) -> list:
        # Gemini uses role "model" for the assistant and wraps text in `parts`.
        return [
            {"role": "model" if h["role"] == "assistant" else "user", "parts": [h["content"]]}
            for h in history
        ]

    async def complete(self, system: str, history: list, user: str,
                       timeout: float | None = None) -> str:
        import asyncio
        self._configure()
        model = self._genai.GenerativeModel(self.model, system_instruction=system)
        contents = self._contents(history) + [{"role": "user", "parts": [user]}]
        # Disable google-api-core's silent multi-minute retry loop so a transient 503
        # can't burn through Free Tier RPM limits in the background and hang the UI.
        resp = await asyncio.to_thread(
            model.generate_content,
            contents,
            request_options={"timeout": timeout or 90, "retry": None},
        )
        return (resp.text or "").strip()

    async def transcribe(self, audio_base64: str) -> str:
        import asyncio
        import base64
        self._configure()
        audio = base64.b64decode(audio_base64)
        model = self._genai.GenerativeModel(self.model)
        resp = await asyncio.to_thread(
            model.generate_content,
            ["Transcribe the following audio exactly. Do not add any commentary.",
             {"mime_type": "audio/webm", "data": audio}],
            request_options={"timeout": 60, "retry": None},
        )
        return (resp.text or "").strip()


class OpenAICompatProvider:
    """Any OpenAI-compatible /v1/chat/completions endpoint — Ollama, LM Studio,
    OpenAI itself, or a proxy. One class, base_url picks the target."""
    supports_audio = False  # local text models don't do STT; voice input needs Gemini

    def __init__(self, preset: str, api_key: str | None = None,
                 model: str | None = None, base_url: str | None = None):
        from openai import OpenAI  # lazy: only imported when selected
        url_env, url_default, local_key, model_env, model_default = _PRESETS[preset]
        base_url = base_url or os.getenv(url_env, url_default)
        # Cloud OpenAI needs a real key; local servers accept any non-empty string.
        api_key = api_key or local_key or os.getenv("OPENAI_API_KEY")
        if not api_key:
            raise RuntimeError("No OpenAI API key — set OPENAI_API_KEY, or enter one in the web UI.")
        self.name = preset
        self.model = model or os.getenv(model_env, model_default)
        self._client = OpenAI(base_url=base_url, api_key=api_key)

    async def complete(self, system: str, history: list, user: str,
                       timeout: float | None = None) -> str:
        import asyncio
        messages = [{"role": "system", "content": system}]
        messages += [{"role": h["role"], "content": h["content"]} for h in history]
        messages.append({"role": "user", "content": user})
        kwargs = {"model": self.model, "messages": messages}
        if timeout is not None and self.name == "openai":
            kwargs["timeout"] = timeout
        resp = await asyncio.to_thread(self._client.chat.completions.create, **kwargs)
        return (resp.choices[0].message.content or "").strip()


def get_provider(name: str | None = None, api_key: str | None = None,
                 model: str | None = None, base_url: str | None = None):
    """Build the provider named by `name` or $LLM_PROVIDER (default: gemini).
    Any credential passed here wins over the environment — that's how a key typed
    into the web UI reaches the model without ever being stored on the server."""
    name = (name or os.getenv("LLM_PROVIDER", DEFAULT_PROVIDER)).lower()
    if name == "gemini":
        return GeminiProvider(api_key, model)
    if name in _PRESETS:
        return OpenAICompatProvider(name, api_key, model, base_url)
    raise RuntimeError(f"Unknown LLM_PROVIDER={name!r}. Use one of: gemini, ollama, lmstudio, openai.")


if __name__ == "__main__":
    # Credential precedence: explicit argument (what the web UI sends) beats the
    # environment, which beats the preset default. Needs `openai` installed; makes
    # no network call — constructing a client doesn't talk to anyone.
    saved = os.environ.get("OPENAI_API_KEY")
    os.environ["OPENAI_API_KEY"] = "env-key"

    p = get_provider("openai", api_key="ui-key", model="m", base_url="http://proxy/v1")
    assert p._client.api_key == "ui-key" and p.model == "m", p.model
    assert get_provider("openai")._client.api_key == "env-key"   # falls back to .env
    assert get_provider("ollama").model == "IPedrax/firefly-v5"  # local preset default
    assert get_provider("ollama", model="mistral").model == "mistral"

    del os.environ["OPENAI_API_KEY"]
    try:
        get_provider("openai")
        raise AssertionError("a cloud provider with no key anywhere must refuse")
    except RuntimeError:
        pass
    assert get_provider("ollama")._client.api_key == "ollama"    # local needs no key
    if saved is not None:
        os.environ["OPENAI_API_KEY"] = saved
    print("providers OK")
