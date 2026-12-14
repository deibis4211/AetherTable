import { API_BASE } from './config';

export interface LorePresetData {
    name?: string;
    charClass?: string;
    charRace?: string;
    stats?: Record<string, number>;
    backstory?: string;
    notes?: string;
    worldNotes?: string;
    dmInstructions?: string;
}

export interface LoreFileMeta {
    filename: string;
    updatedAt: string;
}

function classifyHeading(rawHeading: string): keyof LorePresetData | 'character' | null {
    const h = rawHeading
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    if (/^(character|identity|personaje|ficha)\b/.test(h) && !h.includes('extra') && !h.includes('detail') && !h.includes('dato')) {
        return 'character';
    }
    if (h.includes('backstory') || h.includes('trasfondo') || h.includes('historia del personaje')) {
        return 'backstory';
    }
    if (
        h.includes('extra detail') ||
        h.includes('datos extra') ||
        h.includes('character notes') ||
        h.includes('notas del personaje') ||
        h.includes('gear') ||
        h.includes('equipo')
    ) {
        return 'notes';
    }
    if (h.includes('world') || h.includes('lore') || h.includes('mundo') || h.includes('ambientacion') || h.includes('resumen')) {
        return 'worldNotes';
    }
    if (h.includes('dm instruction') || h.includes('ordenes al dm') || h.includes('instrucciones') || h.includes('dm rules') || h.includes('reglas del dm')) {
        return 'dmInstructions';
    }
    return null;
}

function parseCharacterMeta(body: string, out: LorePresetData): void {
    const lines = body.split('\n');
    for (const rawLine of lines) {
        const line = rawLine.replace(/^[-*•]\s*/, '').replace(/\*\*/g, '').trim();
        const match = line.match(/^([^:]+):\s*(.+)$/);
        if (!match) continue;
        const key = match[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        const val = match[2].trim();
        if (!val) continue;

        if (key === 'name' || key === 'nombre') {
            out.name = val;
        } else if (key === 'class' || key === 'clase' || key === 'role' || key === 'occupation') {
            out.charClass = val;
        } else if (key === 'race' || key === 'raza' || key === 'ancestry') {
            out.charRace = val;
        } else if (key === 'stats' || key === 'atributos' || key === 'estadisticas') {
            const parsed: Record<string, number> = {};
            const pairs = val.matchAll(/([a-zA-Z0-9_]+)\s*[:=]\s*(-?\d+)/g);
            for (const p of pairs) {
                parsed[p[1].toLowerCase()] = Number(p[2]);
            }
            if (Object.keys(parsed).length > 0) {
                out.stats = parsed;
            }
        }
    }
}

/**
 * Parse a Markdown lore & rules file into AetherTable fields.
 * Splits only on level-2 headings (`## ...`), preserving `###` subsections intact.
 * If the file has no recognized `##` headings, puts the whole text into `worldNotes`.
 */
export function parseLoreMarkdown(markdown: string): LorePresetData {
    const text = markdown.replace(/\r\n/g, '\n').trim();
    if (!text) return {};

    const out: LorePresetData = {};
    const headingRe = /^##\s+(.+)$/gm;
    const matches = Array.from(text.matchAll(headingRe));

    if (matches.length === 0) {
        out.worldNotes = text;
        return out;
    }

    let matchedAnySection = false;
    for (let i = 0; i < matches.length; i++) {
        const m = matches[i];
        const title = m[1].trim();
        const start = (m.index ?? 0) + m[0].length;
        const end = i + 1 < matches.length ? (matches[i + 1].index ?? text.length) : text.length;
        const body = text.slice(start, end).trim();
        if (!body) continue;

        const kind = classifyHeading(title);
        if (!kind) continue;
        matchedAnySection = true;

        if (kind === 'character') {
            parseCharacterMeta(body, out);
        } else if (kind === 'backstory' || kind === 'notes' || kind === 'worldNotes' || kind === 'dmInstructions') {
            out[kind] = out[kind] ? `${out[kind]}\n\n${body}` : body;
        }
    }

    if (!matchedAnySection) {
        out.worldNotes = text;
    }

    return out;
}

/** Serialize character identity, backstory, extra details, world lore & DM instructions into a clean `.md` file. */
export function serializeLoreMarkdown(data: LorePresetData): string {
    const sections: string[] = [];
    const title = data.name?.trim() ? `${data.name.trim()} — Lore & DM Rules` : 'Campaign Lore & DM Rules';
    sections.push(`# ${title}`);

    const metaLines: string[] = [];
    if (data.name?.trim()) metaLines.push(`- **Name:** ${data.name.trim()}`);
    if (data.charClass?.trim()) metaLines.push(`- **Class:** ${data.charClass.trim()}`);
    if (data.charRace?.trim()) metaLines.push(`- **Race:** ${data.charRace.trim()}`);
    if (data.stats && Object.keys(data.stats).length > 0) {
        const statsStr = Object.entries(data.stats).map(([k, v]) => `${k}=${v}`).join(', ');
        metaLines.push(`- **Stats:** ${statsStr}`);
    }
    if (metaLines.length > 0) {
        sections.push(`## Character\n${metaLines.join('\n')}`);
    }

    if (data.backstory?.trim()) {
        sections.push(`## Backstory\n${data.backstory.trim()}`);
    }
    if (data.notes?.trim()) {
        sections.push(`## Character Extra Details\n${data.notes.trim()}`);
    }
    if (data.worldNotes?.trim()) {
        sections.push(`## World & Lore\n${data.worldNotes.trim()}`);
    }
    if (data.dmInstructions?.trim()) {
        sections.push(`## DM Instructions\n${data.dmInstructions.trim()}`);
    }

    return `${sections.join('\n\n')}\n`;
}

export function defaultLoreFilename(name?: string): string {
    const slug = (name || 'campaign')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || 'campaign';
    return `${slug}_lore.md`;
}

export function downloadMarkdownFile(filename: string, content: string): void {
    const safeName = filename.toLowerCase().endsWith('.md') ? filename : `${filename}.md`;
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    a.click();
    URL.revokeObjectURL(url);
}

export async function fetchLoreFiles(): Promise<LoreFileMeta[]> {
    try {
        const res = await fetch(`${API_BASE}/api/lore`);
        if (!res.ok) return [];
        const data = await res.json();
        return Array.isArray(data?.files) ? data.files : [];
    } catch {
        return [];
    }
}

export async function fetchLoreFile(filename: string): Promise<{ content?: string; error?: string }> {
    try {
        const res = await fetch(`${API_BASE}/api/lore/${encodeURIComponent(filename)}`);
        const data = res.ok ? await res.json() : null;
        if (!data || data.error) {
            return { error: data?.error || 'Could not load lore file.' };
        }
        return { content: data.content || '' };
    } catch {
        return { error: 'The engine could not be reached.' };
    }
}

export async function saveLoreFileToServer(
    filename: string,
    content: string,
): Promise<{ filename?: string; error?: string }> {
    try {
        const res = await fetch(`${API_BASE}/api/lore`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ filename, content }),
        });
        const data = res.ok ? await res.json() : null;
        if (!data || data.error) {
            return { error: data?.error || 'Could not save lore file.' };
        }
        return { filename: data.filename };
    } catch {
        return { error: 'The engine could not be reached.' };
    }
}
