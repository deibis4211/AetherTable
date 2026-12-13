import type { SheetCharacter } from './components/CharacterSheet';
import { API_BASE } from './config';

export interface SavedMessage {
    role: 'user' | 'ai' | 'error';
    text: string;
}

export interface SavedSession {
    aiRole: 'dm' | 'player';
    rpgSystem: string;
    character: SheetCharacter | null;
    messages: SavedMessage[];
    worldNotes?: string;
    dmInstructions?: string;
    updatedAt: number;
}

const SESSION_KEY = 'aethertable:session:v1';

export function loadSession(): SavedSession | null {
    try {
        const raw = localStorage.getItem(SESSION_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<SavedSession>;
        if (!parsed || typeof parsed !== 'object') return null;
        if (!parsed.character && (!parsed.messages || parsed.messages.length === 0)) {
            return null;
        }
        return {
            aiRole: parsed.aiRole === 'player' ? 'player' : 'dm',
            rpgSystem: typeof parsed.rpgSystem === 'string' && parsed.rpgSystem ? parsed.rpgSystem : 'dnd5e',
            character: parsed.character ?? null,
            messages: Array.isArray(parsed.messages)
                ? parsed.messages.filter(
                    (m): m is SavedMessage =>
                        !!m &&
                        (m.role === 'user' || m.role === 'ai') &&
                        typeof m.text === 'string',
                )
                : [],
            worldNotes: typeof parsed.worldNotes === 'string' ? parsed.worldNotes : '',
            dmInstructions: typeof parsed.dmInstructions === 'string' ? parsed.dmInstructions : '',
            updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
        };
    } catch {
        return null;
    }
}

export function saveSession(session: Omit<SavedSession, 'updatedAt'>): void {
    try {
        const cleanMessages = session.messages.filter(m => m.role === 'user' || m.role === 'ai');
        const payload: SavedSession = { ...session, messages: cleanMessages, updatedAt: Date.now() };
        localStorage.setItem(SESSION_KEY, JSON.stringify(payload));
    } catch {
        // Ignore storage quota / private mode failures
    }
}

export function clearSession(): void {
    try {
        localStorage.removeItem(SESSION_KEY);
    } catch {
        // Ignore storage errors
    }
}

export async function fetchServerSession(): Promise<SavedSession | null> {
    try {
        const res = await fetch(`${API_BASE}/api/session`);
        if (!res.ok) return null;
        const data = await res.json();
        const s = data?.session;
        if (!s || typeof s !== 'object') return null;

        const rawHistory: Array<{ role?: string; content?: string }> = Array.isArray(s.history) ? s.history : [];
        const messages: SavedMessage[] = [];
        rawHistory.forEach((h, idx) => {
            const content = typeof h?.content === 'string' ? h.content : '';
            if (!content) return;
            if (
                idx === 0 &&
                h.role === 'user' &&
                (content.startsWith('Begin the session:') || content.startsWith('Introduce yourself to the party'))
            ) {
                return;
            }
            messages.push({
                role: h.role === 'assistant' || h.role === 'ai' ? 'ai' : 'user',
                text: content,
            });
        });

        if (!s.character && messages.length === 0) return null;

        return {
            aiRole: s.aiRole === 'player' ? 'player' : 'dm',
            rpgSystem: typeof s.rpgSystem === 'string' && s.rpgSystem ? s.rpgSystem : 'dnd5e',
            character: s.character ?? null,
            messages,
            worldNotes: typeof s.worldNotes === 'string' ? s.worldNotes : '',
            dmInstructions: typeof s.dmInstructions === 'string' ? s.dmInstructions : '',
            updatedAt: Date.now(),
        };
    } catch {
        return null;
    }
}
