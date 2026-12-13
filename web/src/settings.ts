// Bring-your-own-key settings.
//
// AetherTable ships with no API key of its own. The player picks a backend here and,
// for the cloud ones, pastes their own key. It is kept in this browser's localStorage
// and sent along with each request so the server can build that provider for that turn
// — never written to disk server-side, never logged, never shared between players.
//
// The local options (Ollama, LM Studio) need no key at all: the model runs on your
// machine and nothing leaves the box.

export type ProviderId = 'ollama' | 'lmstudio' | 'gemini' | 'openai';

export interface Settings {
    provider: ProviderId;
    apiKey: string;
    model: string;
    baseUrl: string;
}

export interface ProviderInfo {
    label: string;
    /** cloud providers need a key; local servers accept anything */
    needsKey: boolean;
    /** only Gemini can transcribe speech, so the mic is hidden elsewhere */
    voice: boolean;
    model: string;
    baseUrl: string;
    hint: string;
    keyUrl?: string;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
    ollama: {
        label: 'Ollama — local, free',
        needsKey: false,
        voice: false,
        model: 'IPedrax/firefly-v5',
        baseUrl: 'http://localhost:11434/v1',
        hint: 'Runs on your machine. Start it with `ollama serve`, then `ollama pull IPedrax/firefly-v5`. Any other Ollama model works — just change the name.',
    },
    lmstudio: {
        label: 'LM Studio — local, free',
        needsKey: false,
        voice: false,
        model: 'local-model',
        baseUrl: 'http://localhost:1234/v1',
        hint: 'Runs on your machine. Load a model in LM Studio and start its local server.',
    },
    gemini: {
        label: 'Google Gemini — cloud',
        needsKey: true,
        voice: true,
        model: 'gemini-3.5-flash-lite',
        baseUrl: '',
        hint: 'Your key is stored only in this browser. Gemini is also the only backend that can hear you speak.',
        keyUrl: 'https://aistudio.google.com/apikey',
    },
    openai: {
        label: 'OpenAI — cloud or any compatible endpoint',
        needsKey: true,
        voice: false,
        model: 'gpt-4o-mini',
        baseUrl: 'https://api.openai.com/v1',
        hint: 'Works with OpenAI or any server that speaks the same API — change the endpoint below to use a proxy.',
        keyUrl: 'https://platform.openai.com/api-keys',
    },
};

export const providerOrder: ProviderId[] = ['ollama', 'lmstudio', 'gemini', 'openai'];

const KEY = 'aethertable:settings';

export function defaultsFor(provider: ProviderId): Settings {
    const p = PROVIDERS[provider];
    return { provider, apiKey: '', model: p.model, baseUrl: p.baseUrl };
}

export function loadSettings(): Settings {
    try {
        const raw = localStorage.getItem(KEY);
        if (raw) {
            const s = JSON.parse(raw) as Partial<Settings>;
            if (s.provider && PROVIDERS[s.provider]) {
                const merged = { ...defaultsFor(s.provider), ...s } as Settings;
                if (merged.provider === 'gemini' && merged.model === 'gemini-2.5-flash') {
                    merged.model = PROVIDERS.gemini.model;
                }
                return merged;
            }
        }
    } catch { /* unreadable or corrupt — fall through to the default */ }
    return defaultsFor('ollama');   // local & free is the honest default
}

export function saveSettings(s: Settings): void {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ }
}

/** A cloud provider with no key can't answer — the UI nudges you to settings first. */
export function isConfigured(s: Settings): boolean {
    return !PROVIDERS[s.provider].needsKey || s.apiKey.trim().length > 0;
}
