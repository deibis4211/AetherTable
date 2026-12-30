import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
    Mic, MicOff, Volume2, VolumeX, Send, ScrollText, X,
    TriangleAlert, Dices, RotateCcw, RefreshCw, BookOpen, BookMarked,
    Upload, Download, FileDown,
} from 'lucide-react';
import { motion } from 'framer-motion';
import CharacterSheet, { type SheetCharacter } from './CharacterSheet';
import StoryRecapModal from './StoryRecapModal';
import { MarkdownMessage } from './MarkdownText';
import { API_BASE, wsUrl } from '../config';
import { loadSettings, PROVIDERS } from '../settings';
import { clearSession, fetchServerSession, loadSession, saveSession, type SavedMessage } from '../sessionStore';
import {
    defaultLoreFilename,
    downloadMarkdownFile,
    fetchLoreFile,
    fetchLoreFiles,
    parseLoreMarkdown,
    saveLoreFileToServer,
    serializeLoreMarkdown,
    type LoreFileMeta,
} from '../loreMarkdown';
import { setActiveSystem, systemLogo } from '../theme';
import { useT } from '../i18n';

const SYSTEM_LABELS: Record<string, string> = {
    dnd5e: 'D&D 5e', coc: 'Call of Cthulhu', enigma: 'Enigma of Fear', pathfinder: 'Pathfinder 2e', cyberpunk: 'Cyberpunk RED',
};

const DEFAULT_DIE_BY_SYSTEM: Record<string, string> = {
    dnd5e: '1d20',
    pathfinder: '1d20',
    coc: '1d100',
    cyberpunk: '1d10!',
    enigma: '2d20kh1',
};

const QUICK_DICE = ['1d20', '1d100', '1d12', '1d10', '1d8', '1d6', '1d4'];

const abilityMod = (v: number) => Math.floor((v - 10) / 2);
const fmtMod = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

interface GameSessionProps {
    aiRole?: 'dm' | 'player';
    rpgSystem?: string;
    character?: SheetCharacter | null;
}

interface LocationState {
    aiRole?: 'dm' | 'player';
    rpgSystem?: string;
    character?: SheetCharacter | null;
    resume?: boolean;
    fresh?: boolean;
}

const GameSession: React.FC<GameSessionProps> = ({ aiRole: propAiRole, rpgSystem: propRpgSystem, character: propCharacter }) => {
    const t = useT();
    const location = useLocation();
    const navigate = useNavigate();

    const [sessionInit] = useState(() => {
        const navState = (location.state as LocationState | null) || {};
        const saved = loadSession();

        // Always prefer the saved session so F5 / reload NEVER wipes an ongoing campaign.
        // New campaigns explicitly reset storage in CharacterCreator before navigating here.
        if (saved) {
            return {
                aiRole: saved.aiRole,
                rpgSystem: saved.rpgSystem,
                character: saved.character,
                messages: saved.messages,
                worldNotes: saved.worldNotes ?? '',
                dmInstructions: saved.dmInstructions ?? '',
            };
        }

        return {
            aiRole: navState.aiRole ?? propAiRole ?? 'dm',
            rpgSystem: navState.rpgSystem ?? propRpgSystem ?? 'dnd5e',
            character: navState.character ?? propCharacter ?? null,
            messages: [] as SavedMessage[],
            worldNotes: '',
            dmInstructions: '',
        };
    });

    const isFreshCampaign = Boolean((location.state as LocationState | null)?.fresh);
    const [aiRole, setAiRole] = useState<'dm' | 'player'>(sessionInit.aiRole);
    const [rpgSystem, setRpgSystem] = useState<string>(sessionInit.rpgSystem);
    const [character, setCharacter] = useState<SheetCharacter | null>(sessionInit.character);
    const [worldNotes, setWorldNotes] = useState<string>(sessionInit.worldNotes);
    const [dmInstructions, setDmInstructions] = useState<string>(sessionInit.dmInstructions);
    const [isHydrating, setIsHydrating] = useState<boolean>(!isFreshCampaign && sessionInit.messages.length === 0);
    const [isRecording, setIsRecording] = useState(false);
    const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected' | 'connecting'>('connecting');
    const [reconnectNonce, setReconnectNonce] = useState(0);
    const [messages, setMessages] = useState<SavedMessage[]>(sessionInit.messages);
    const [isThinking, setIsThinking] = useState(false);
    const [inputText, setInputText] = useState('');
    // Muted by default: speech costs a round-trip to gTTS, and text is the honest default.
    const [isMuted, setIsMuted] = useState(true);
    const [showSheet, setShowSheet] = useState(false);
    const [showNotes, setShowNotes] = useState(false);
    const [showRecap, setShowRecap] = useState(false);
    const [showDiceBar, setShowDiceBar] = useState(false);
    const [loreFiles, setLoreFiles] = useState<LoreFileMeta[]>([]);
    const [selectedLoreFile, setSelectedLoreFile] = useState('');
    const [loreStatus, setLoreStatus] = useState('');
    const loreFileInputRef = useRef<HTMLInputElement | null>(null);
    const [diceExpr, setDiceExpr] = useState(DEFAULT_DIE_BY_SYSTEM[rpgSystem] ?? '1d20');
    const [diceError, setDiceError] = useState('');
    const [isRolling, setIsRolling] = useState(false);

    // Read once per mount — the settings screen is a separate route, so coming back
    // from it remounts this component with the fresh provider and key.
    const [settings] = useState(loadSettings);
    const canHear = PROVIDERS[settings.provider].voice;

    useEffect(() => {
        setActiveSystem(rpgSystem);
    }, [rpgSystem]);

    const wsRef = useRef<WebSocket | null>(null);
    const retryCountRef = useRef(0);
    const pendingMessageRef = useRef<string | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const isMutedRef = useRef(isMuted);
    const messagesRef = useRef<SavedMessage[]>(messages);
    const characterRef = useRef<SheetCharacter | null>(character);
    const worldNotesRef = useRef<string>(worldNotes);
    const dmInstructionsRef = useRef<string>(dmInstructions);
    const hasOpenedRef = useRef(sessionInit.messages.length > 0);
    const bottomRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        isMutedRef.current = isMuted;
    }, [isMuted]);

    useEffect(() => {
        messagesRef.current = messages;
        characterRef.current = character;
        worldNotesRef.current = worldNotes;
        dmInstructionsRef.current = dmInstructions;
        if (!isHydrating) {
            saveSession({ aiRole, rpgSystem, character, messages, worldNotes, dmInstructions });
        }
    }, [aiRole, rpgSystem, character, messages, worldNotes, dmInstructions, isHydrating]);

    // If localStorage had no messages (e.g. closed incognito tab, cleared site data,
    // or opened a different browser), recover automatically from saves/current_campaign.json.
    useEffect(() => {
        if (!isHydrating) return;
        let cancelled = false;
        fetchServerSession().then(serverSession => {
            if (cancelled) return;
            if (serverSession && serverSession.messages.length > 0) {
                setAiRole(serverSession.aiRole);
                setRpgSystem(serverSession.rpgSystem);
                setCharacter(serverSession.character);
                setWorldNotes(serverSession.worldNotes ?? '');
                setDmInstructions(serverSession.dmInstructions ?? '');
                setMessages(serverSession.messages);
                messagesRef.current = serverSession.messages;
                characterRef.current = serverSession.character;
                worldNotesRef.current = serverSession.worldNotes ?? '';
                dmInstructionsRef.current = serverSession.dmInstructions ?? '';
                hasOpenedRef.current = true;
                saveSession(serverSession);
            }
            setIsHydrating(false);
        });
        return () => { cancelled = true; };
    }, [isHydrating]);

    useEffect(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, [messages, isThinking]);

    useEffect(() => {
        if (isHydrating) return;
        let disposed = false;
        let reconnectTimer: number | null = null;
        setConnectionStatus('connecting');
        const ws = new WebSocket(wsUrl('/ws'));

        ws.onopen = () => {
            if (disposed || wsRef.current !== ws) return;
            retryCountRef.current = 0;
            setConnectionStatus('connected');

            const existing = messagesRef.current.filter(m => m.role === 'user' || m.role === 'ai');
            if (existing.length > 0) {
                ws.send(JSON.stringify({
                    type: 'sync_history',
                    history: existing.map(m => ({ role: m.role, content: m.text })),
                }));
                hasOpenedRef.current = true;
            }

            if (pendingMessageRef.current) {
                const pending = pendingMessageRef.current;
                pendingMessageRef.current = null;
                hasOpenedRef.current = true;
                setMessages(prev => [...prev, { role: 'user', text: pending }]);
                setIsThinking(true);
                ws.send(JSON.stringify({
                    isMuted: isMutedRef.current,
                    aiRole,
                    rpgSystem,
                    character: characterRef.current,
                    worldNotes: worldNotesRef.current,
                    dmInstructions: dmInstructionsRef.current,
                    settings,
                    type: 'message',
                    content: pending,
                }));
            } else if (existing.length === 0 && !hasOpenedRef.current) {
                hasOpenedRef.current = true;
                const opener = aiRole === 'dm'
                    ? 'Begin the session: set the opening scene and hook me in.'
                    : 'Introduce yourself to the party as we meet at the tavern.';
                setIsThinking(true);
                ws.send(JSON.stringify({
                    isMuted: isMutedRef.current,
                    aiRole,
                    rpgSystem,
                    character: characterRef.current,
                    worldNotes: worldNotesRef.current,
                    dmInstructions: dmInstructionsRef.current,
                    settings,
                    type: 'message',
                    content: opener,
                }));
            }
        };
        ws.onclose = () => {
            if (disposed || wsRef.current !== ws) return;
            setConnectionStatus('disconnected');
            setIsThinking(false);
            if (pendingMessageRef.current) {
                const failed = pendingMessageRef.current;
                pendingMessageRef.current = null;
                setInputText(prev => prev || failed);
                setMessages(prev => [...prev, { role: 'error', text: t('Connection lost. Is the engine running on the other end?') }]);
            }
            const delay = Math.min(1000 * 2 ** retryCountRef.current, 5000);
            retryCountRef.current += 1;
            reconnectTimer = window.setTimeout(() => {
                if (!disposed) setReconnectNonce(n => n + 1);
            }, delay);
        };
        ws.onerror = (event) => console.error('WebSocket error:', event);

        ws.onmessage = (event) => {
            if (disposed) return;
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'transcription') {
                    setMessages(prev => [...prev, { role: 'user', text: data.content }]);
                } else if (data.type === 'text_response') {
                    setIsThinking(false);
                    setMessages(prev => [...prev, { role: 'ai', text: data.content }]);
                } else if (data.type === 'audio_response') {
                    // Play Audio if not muted
                    if (!isMutedRef.current) {
                        const audio = new Audio(`data:audio/mp3;base64,${data.content}`);
                        audio.play();
                    }
                } else if (data.type === 'error') {
                    // The engine couldn't be built or reached — almost always a missing
                    // or wrong key, or a local model server that isn't running.
                    setIsThinking(false);
                    setMessages(prev => [...prev, { role: 'error', text: data.content }]);
                }
            } catch {
                // Fallback for plain text
                setIsThinking(false);
                setMessages(prev => [...prev, { role: 'ai', text: event.data }]);
            }
        };

        wsRef.current = ws;

        return () => {
            disposed = true;
            if (reconnectTimer !== null) {
                window.clearTimeout(reconnectTimer);
            }
            if (wsRef.current === ws) {
                wsRef.current = null;
            }
            ws.close();
        };
    }, [reconnectNonce, isHydrating]);

    useEffect(() => {
        if (isHydrating) return;
        const wake = () => {
            const state = wsRef.current?.readyState;
            if (state !== WebSocket.OPEN && state !== WebSocket.CONNECTING) {
                retryCountRef.current = 0;
                setReconnectNonce(n => n + 1);
            }
        };
        window.addEventListener('focus', wake);
        window.addEventListener('online', wake);
        return () => {
            window.removeEventListener('focus', wake);
            window.removeEventListener('online', wake);
        };
    }, [isHydrating]);

    const startRecording = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            const mediaRecorder = new MediaRecorder(stream);
            mediaRecorderRef.current = mediaRecorder;
            audioChunksRef.current = [];

            mediaRecorder.ondataavailable = (event) => {
                if (event.data.size > 0) {
                    audioChunksRef.current.push(event.data);
                }
            };

            mediaRecorder.onstop = () => {
                const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
                sendAudio(audioBlob);
                stream.getTracks().forEach(track => track.stop());
            };

            mediaRecorder.start();
            setIsRecording(true);
        } catch (err) {
            console.error('Error accessing microphone:', err);
        }
    };

    const stopRecording = () => {
        if (mediaRecorderRef.current && isRecording) {
            mediaRecorderRef.current.stop();
            setIsRecording(false);
        }
    };

    const turnPayload = (extra: Record<string, unknown>) => JSON.stringify({
        isMuted,
        aiRole,
        rpgSystem,
        character,
        worldNotes,
        dmInstructions,
        settings,          // provider + key travel with every turn; nothing is stored server-side
        ...extra,
    });

    const sendAudio = (blob: Blob) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64Audio = (reader.result as string).split(',')[1];
                setIsThinking(true);
                wsRef.current?.send(turnPayload({ type: 'audio_input', content: base64Audio }));
            };
            reader.readAsDataURL(blob);
            // The real transcription comes back over the socket and is rendered then.
        }
    };

    const sendMessageText = (text: string) => {
        const trimmed = text.trim();
        if (!trimmed || isThinking) return;

        if (wsRef.current?.readyState !== WebSocket.OPEN) {
            pendingMessageRef.current = trimmed;
            setIsThinking(true);
            if (wsRef.current?.readyState !== WebSocket.CONNECTING) {
                retryCountRef.current = 0;
                setReconnectNonce(n => n + 1);
            }
            return;
        }

        setMessages(prev => [...prev, { role: 'user', text: trimmed }]);
        setIsThinking(true);
        wsRef.current.send(turnPayload({ type: 'message', content: trimmed }));
    };

    const handleSendText = () => {
        if (!inputText.trim() || isThinking) return;
        const text = inputText;
        setInputText('');
        sendMessageText(text);
    };

    const handleRollDice = async (exprOverride?: string) => {
        const expr = (exprOverride ?? diceExpr).trim();
        if (!expr || isRolling || isThinking) return;
        setDiceError('');
        setIsRolling(true);
        try {
            const res = await fetch(`${API_BASE}/api/roll/${encodeURIComponent(expr)}`, { method: 'POST' });
            const data = res.ok ? await res.json() : null;
            if (!data || data.error) {
                setDiceError(data?.error || t('Invalid dice expression.'));
                return;
            }
            const rollsStr = Array.isArray(data.rolls) ? data.rolls.join(', ') : '';
            const modStr = data.modifier ? ` ${fmtMod(data.modifier)}` : '';
            const detail = rollsStr ? ` (${rollsStr}${modStr})` : '';
            const note = inputText.trim() ? `${inputText.trim()} — ` : '';
            setInputText('');
            setShowDiceBar(false);
            sendMessageText(`${note}🎲 [${data.expression} -> ${data.total}]${detail}`);
        } catch {
            setDiceError(t('The engine could not be reached.'));
        } finally {
            setIsRolling(false);
        }
    };

    useEffect(() => {
        if (!showNotes) return;
        fetchLoreFiles().then(files => {
            setLoreFiles(files);
            if (files.length > 0 && !selectedLoreFile) {
                setSelectedLoreFile(files[0].filename);
            }
        });
    }, [showNotes]);

    const applyLoreMarkdown = (md: string, label: string) => {
        const parsed = parseLoreMarkdown(md);
        if (parsed.worldNotes !== undefined) setWorldNotes(parsed.worldNotes);
        if (parsed.dmInstructions !== undefined) setDmInstructions(parsed.dmInstructions);
        if (parsed.backstory !== undefined || parsed.notes !== undefined) {
            setCharacter(prev => prev ? {
                ...prev,
                ...(parsed.backstory !== undefined ? { backstory: parsed.backstory } : {}),
                ...(parsed.notes !== undefined ? { notes: parsed.notes } : {}),
            } : prev);
        }
        setLoreStatus(`${t('Loaded')}: ${label}`);
    };

    const buildSessionLoreMd = () => serializeLoreMarkdown({
        name: character?.name,
        charClass: character?.class,
        charRace: character?.race,
        stats: character?.stats,
        backstory: character?.backstory,
        notes: character?.notes,
        worldNotes,
        dmInstructions,
    });

    const handleSaveSessionLore = async () => {
        const filename = selectedLoreFile || defaultLoreFilename(character?.name);
        const res = await saveLoreFileToServer(filename, buildSessionLoreMd());
        if (res.error) {
            setLoreStatus(res.error);
            return;
        }
        const savedName = res.filename || filename;
        setSelectedLoreFile(savedName);
        setLoreStatus(`${t('Saved to server')}: saves/${savedName}`);
        fetchLoreFiles().then(setLoreFiles);
    };

    const handleLoadSessionLore = async (filename: string) => {
        if (!filename) return;
        const res = await fetchLoreFile(filename);
        if (res.error) {
            setLoreStatus(res.error);
            return;
        }
        applyLoreMarkdown(res.content || '', filename);
    };

    const handleImportSessionMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const text = await file.text();
        applyLoreMarkdown(text, file.name);
        e.target.value = '';
    };

    const handleNewCampaign = async () => {
        if (!window.confirm(t('Start a new campaign? Your current campaign will be archived in saves/ and a new one will start.'))) return;
        try {
            await fetch(`${API_BASE}/api/session/archive`, { method: 'POST' });
        } catch {
            // Best-effort server archive
        }
        clearSession();
        navigate('/setup');
    };

    const narratorName = aiRole === 'player' && character?.name ? character.name : t('The Dungeon Master');
    const usesD20Mod = rpgSystem === 'dnd5e' || rpgSystem === 'pathfinder';
    const statChips = usesD20Mod && character?.stats
        ? Object.entries(character.stats).slice(0, 6)
        : [];
    const primaryDie = DEFAULT_DIE_BY_SYSTEM[rpgSystem] ?? '1d20';
    const quickButtons = Array.from(new Set([primaryDie, ...QUICK_DICE]));

    return (
        <div className="flex flex-col h-full panel frame-ornate p-4 md:p-5 relative overflow-hidden">
            {showSheet && (
                <div className="absolute inset-0 z-30 flex justify-end bg-black/60" onClick={() => setShowSheet(false)}>
                    <motion.div
                        initial={{ x: 40, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        transition={{ duration: 0.25 }}
                        className="w-full max-w-sm h-full panel p-5 overflow-y-auto custom-scrollbar"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between mb-4 pb-2 border-b border-gold-dim/30">
                            <h2 className="font-serif text-lg text-gold-accent">{t('Character Sheet')}</h2>
                            <button onClick={() => setShowSheet(false)} className="text-parchment-dim hover:text-gold-accent" aria-label={t('Close sheet')}>
                                <X size={18} />
                            </button>
                        </div>
                        <CharacterSheet character={character} systemId={rpgSystem} />
                    </motion.div>
                </div>
            )}
            {showNotes && (
                <div className="absolute inset-0 z-30 flex justify-end bg-black/60" onClick={() => setShowNotes(false)}>
                    <motion.div
                        initial={{ x: 40, opacity: 0 }}
                        animate={{ x: 0, opacity: 1 }}
                        transition={{ duration: 0.25 }}
                        className="w-full max-w-md h-full panel p-5 overflow-y-auto custom-scrollbar flex flex-col gap-4"
                        onClick={e => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between pb-2 border-b border-gold-dim/30">
                            <h2 className="font-serif text-lg text-gold-accent">{t('World, Lore & DM Rules')}</h2>
                            <button onClick={() => setShowNotes(false)} className="text-parchment-dim hover:text-gold-accent" aria-label={t('Close notes')}>
                                <X size={18} />
                            </button>
                        </div>
                        <p className="font-body text-xs text-parchment-dim/80 italic leading-relaxed">
                            {t('Changes save automatically and apply on your very next turn.')}
                        </p>

                        <div className="p-3 rounded-lg bg-forest-dark/70 border border-gold-dim/30 space-y-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <input
                                    ref={loreFileInputRef}
                                    type="file"
                                    accept=".md,.markdown,.txt"
                                    onChange={handleImportSessionMd}
                                    className="hidden"
                                />
                                <button
                                    type="button"
                                    onClick={() => loreFileInputRef.current?.click()}
                                    className="btn-ghost text-[10px] px-2.5 py-1 flex items-center gap-1"
                                >
                                    <Upload size={11} /> {t('Import .md')}
                                </button>
                                <button
                                    type="button"
                                    onClick={handleSaveSessionLore}
                                    className="btn-ghost text-[10px] px-2.5 py-1 flex items-center gap-1"
                                >
                                    <FileDown size={11} /> {t('Save .md to Server')}
                                </button>
                                <button
                                    type="button"
                                    onClick={() => {
                                        const fn = selectedLoreFile || defaultLoreFilename(character?.name);
                                        downloadMarkdownFile(fn, buildSessionLoreMd());
                                        setLoreStatus(`${t('Downloaded')}: ${fn}`);
                                    }}
                                    className="btn-ghost text-[10px] px-2.5 py-1 flex items-center gap-1"
                                >
                                    <Download size={11} /> {t('Download .md')}
                                </button>
                            </div>
                            {loreFiles.length > 0 && (
                                <div className="flex items-center gap-1.5">
                                    <select
                                        value={selectedLoreFile}
                                        onChange={(e) => setSelectedLoreFile(e.target.value)}
                                        className="flex-1 bg-forest-base border border-forest-light text-parchment px-2 py-1 rounded text-[11px] focus:outline-none focus:border-gold-accent"
                                    >
                                        {loreFiles.map(f => (
                                            <option key={f.filename} value={f.filename}>{f.filename}</option>
                                        ))}
                                    </select>
                                    <button
                                        type="button"
                                        onClick={() => handleLoadSessionLore(selectedLoreFile)}
                                        className="btn-rune text-[10px] px-2.5 py-1"
                                    >
                                        {t('Load Preset')}
                                    </button>
                                </div>
                            )}
                            {loreStatus && (
                                <p className="text-[11px] font-body italic text-gold-accent/90">{loreStatus}</p>
                            )}
                        </div>

                        <div>
                            <label className="block font-serif text-[11px] uppercase tracking-widest text-gold-accent mb-1.5">
                                {t('DM Instructions')}
                            </label>
                            <textarea
                                rows={4}
                                value={dmInstructions}
                                onChange={(e) => setDmInstructions(e.target.value)}
                                className="field-rune w-full p-3 text-sm font-body leading-relaxed resize-y"
                                placeholder={t('e.g. Always narrate in Spanish, keep replies to 2-3 paragraphs, ask me to roll instead of rolling for me, track gold and inventory…')}
                            />
                        </div>

                        <div>
                            <label className="block font-serif text-[11px] uppercase tracking-widest text-gold-accent mb-1.5">
                                {t('World & Lore')}
                            </label>
                            <textarea
                                rows={5}
                                value={worldNotes}
                                onChange={(e) => setWorldNotes(e.target.value)}
                                className="field-rune w-full p-3 text-sm font-body leading-relaxed resize-y"
                                placeholder={t('Setting, cities, factions, NPCs, magic/cosmic rules, active quests…')}
                            />
                        </div>

                        {character && (
                            <>
                                <div>
                                    <label className="block font-serif text-[11px] uppercase tracking-widest text-gold-accent mb-1.5">
                                        {t('Character Extra Details (Gear, Traits, Powers)')}
                                    </label>
                                    <textarea
                                        rows={4}
                                        value={character.notes || ''}
                                        onChange={(e) => setCharacter(prev => prev ? { ...prev, notes: e.target.value } : prev)}
                                        className="field-rune w-full p-3 text-sm font-body leading-relaxed resize-y"
                                        placeholder={t('Inventory, gold, curses, special abilities, contacts, flaws…')}
                                    />
                                </div>

                                <div>
                                    <label className="block font-serif text-[11px] uppercase tracking-widest text-gold-accent mb-1.5">
                                        {t('Character Backstory')}
                                    </label>
                                    <textarea
                                        rows={3}
                                        value={character.backstory || ''}
                                        onChange={(e) => setCharacter(prev => prev ? { ...prev, backstory: e.target.value } : prev)}
                                        className="field-rune w-full p-3 text-sm font-body leading-relaxed resize-y"
                                        placeholder={t('Origin, history, goals…')}
                                    />
                                </div>
                            </>
                        )}
                    </motion.div>
                </div>
            )}
            <StoryRecapModal
                open={showRecap}
                onClose={() => setShowRecap(false)}
                messages={messages}
                character={character}
                worldNotes={worldNotes}
                rpgSystem={rpgSystem}
                settings={settings}
            />
            {/* Header / Status */}
            <div className="flex flex-wrap gap-2 justify-between items-center mb-4 text-[11px] uppercase tracking-widest border-b border-gold-dim/30 pb-3">
                <div className="flex items-center gap-2 text-parchment-dim">
                    <img src={systemLogo(rpgSystem)} alt="" className="w-6 h-6 -my-1 mr-1" />
                    <span className={`w-2 h-2 rounded-full ${connectionStatus === 'connected'
                        ? 'bg-forest-light shadow-[0_0_8px_2px_rgba(74,122,74,0.7)]'
                        : 'bg-blood-red shadow-[0_0_8px_2px_rgba(138,28,28,0.7)]'}`}></span>
                    <span className="font-serif">{t(connectionStatus === 'connected' ? 'Attuned' : connectionStatus === 'connecting' ? 'Attuning…' : 'Severed')}</span>
                    {connectionStatus === 'disconnected' && (
                        <button
                            onClick={() => setReconnectNonce(n => n + 1)}
                            className="btn-ghost text-[10px] px-2 py-0.5 flex items-center gap-1 ml-1"
                            title={t('Reconnect')}
                        >
                            <RefreshCw size={10} /> {t('Reconnect')}
                        </button>
                    )}
                </div>
                <div className="flex items-center gap-3 md:gap-4 text-parchment-dim">
                    <button
                        onClick={() => setIsMuted(!isMuted)}
                        className={`transition-colors ${isMuted ? 'text-blood-red' : 'hover:text-gold-accent'}`}
                        title={t(isMuted ? 'Unmute the Voice' : 'Mute the Voice')}
                        aria-label={t(isMuted ? 'Unmute' : 'Mute')}
                    >
                        {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                    </button>
                    <button
                        onClick={() => setShowSheet(true)}
                        className="btn-ghost text-[10px] px-2.5 py-1 flex items-center gap-1"
                    >
                        <ScrollText size={12} /> {t('Sheet')}
                    </button>
                    <button
                        onClick={() => setShowNotes(true)}
                        className="btn-ghost text-[10px] px-2.5 py-1 flex items-center gap-1"
                        title={t('World, Lore & DM Rules')}
                    >
                        <BookOpen size={12} /> {t('Lore & Rules')}
                    </button>
                    <button
                        onClick={() => setShowRecap(true)}
                        className="btn-ghost text-[10px] px-2.5 py-1 flex items-center gap-1"
                        title={t('Story Chronicle & Recap')}
                    >
                        <BookMarked size={12} /> {t('Chronicle')}
                    </button>
                    <button
                        onClick={handleNewCampaign}
                        className="btn-ghost text-[10px] px-2.5 py-1 flex items-center gap-1"
                        title={t('New Campaign')}
                    >
                        <RotateCcw size={12} /> <span className="hidden sm:inline">{t('New')}</span>
                    </button>
                    <button
                        onClick={() => navigate('/settings')}
                        className="hidden sm:inline font-serif text-gold-accent hover:text-gold-bright transition-colors normal-case"
                        title={t('Engine Settings')}
                    >
                        {settings.model}
                    </button>
                    <span className="hidden md:inline text-gold-dim/40">•</span>
                    <span className="hidden md:inline font-serif text-gold-accent">{SYSTEM_LABELS[rpgSystem] ?? rpgSystem}</span>
                    <span className="text-gold-dim">({t(aiRole === 'dm' ? 'DM' : 'Ally')})</span>
                </div>
            </div>

            {/* The Chronicle */}
            <div className="flex-1 overflow-y-auto space-y-5 mb-4 pr-2 custom-scrollbar">
                {messages.length === 0 && !isThinking && (
                    <div className="h-full flex flex-col items-center justify-center text-center px-6">
                        <ScrollText size={40} className="text-gold-dim/50 mb-4 candle-glow" />
                        <p className="font-body italic text-parchment-dim/70 text-lg max-w-md leading-relaxed">
                            {t('"Speak or write, adventurer. The Dungeon Master leans close, quill poised, awaiting the first turn of your tale…"')}
                        </p>
                    </div>
                )}
                {messages.map((msg, idx) => (
                    <motion.div
                        key={idx}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.35 }}
                        className={msg.role === 'user' ? 'ml-auto max-w-[85%]' : 'mr-auto max-w-[92%]'}
                    >
                        {msg.role === 'ai' ? (
                            <div className="panel-parchment p-5 md:p-6">
                                <div className="flex items-center gap-2 mb-2 pb-2 border-b border-[rgba(42,32,22,0.15)]">
                                    <span className="w-6 h-6 rounded-full bg-blood-red flex items-center justify-center text-parchment text-[11px] shadow-inner">✦</span>
                                    <span className="font-serif text-xs uppercase tracking-widest text-ink-dim">{narratorName}</span>
                                </div>
                                <MarkdownMessage
                                    content={msg.text}
                                    dropCap
                                    className="font-body text-[1.05rem] leading-relaxed text-ink"
                                    strongClass="font-bold text-ink"
                                />
                            </div>
                        ) : msg.role === 'error' ? (
                            <div className="p-4 rounded-lg bg-blood-red/15 border border-blood-red/60">
                                <p className="font-serif text-[10px] uppercase tracking-widest text-ember mb-1 flex items-center gap-1.5">
                                    <TriangleAlert size={12} /> {t('The aether refuses')}
                                </p>
                                <p className="font-body text-sm leading-relaxed text-parchment-dim">{msg.text}</p>
                                <div className="mt-2 flex items-center gap-4">
                                    {connectionStatus !== 'connected' && (
                                        <button
                                            onClick={() => { retryCountRef.current = 0; setReconnectNonce(n => n + 1); }}
                                            className="text-xs text-gold-accent hover:text-gold-bright underline font-body"
                                        >
                                            {t('Reconnect')}
                                        </button>
                                    )}
                                    <button onClick={() => navigate('/settings')} className="text-xs text-gold-accent hover:text-gold-bright underline font-body">
                                        {t('Engine Settings')}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="p-4 rounded-lg bg-forest-base/70 border border-forest-light shadow-lg">
                                <p className="font-serif text-[10px] uppercase tracking-widest text-gold-accent/70 mb-1">{t('You')}</p>
                                <MarkdownMessage
                                    content={msg.text}
                                    className="font-body text-[1.02rem] leading-relaxed text-parchment"
                                    strongClass="font-bold text-parchment"
                                />
                            </div>
                        )}
                    </motion.div>
                ))}
                {isThinking && (
                    <div className="mr-auto max-w-[92%]">
                        <div className="panel-parchment p-4 md:p-5 opacity-85 animate-pulse">
                            <div className="flex items-center gap-2">
                                <span className="w-6 h-6 rounded-full bg-blood-red flex items-center justify-center text-parchment text-[11px] shadow-inner">✦</span>
                                <span className="font-serif text-xs uppercase tracking-widest text-ink-dim">{narratorName}…</span>
                            </div>
                        </div>
                    </div>
                )}
                <div ref={bottomRef} />
            </div>

            {/* Controls */}
            <div className="flex flex-col gap-3 pt-4 border-t border-gold-dim/30">
                {showDiceBar && (
                    <div className="p-3 rounded-lg bg-forest-dark/90 border border-gold-dim/50 space-y-2.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                            {quickButtons.map(die => (
                                <button
                                    key={die}
                                    type="button"
                                    onClick={() => setDiceExpr(die)}
                                    className={`text-[11px] px-2.5 py-1 rounded border font-mono transition-colors ${diceExpr === die
                                        ? 'bg-gold-accent/20 border-gold-accent text-gold-bright'
                                        : 'bg-forest-base/60 border-forest-light/40 text-parchment-dim hover:border-gold-dim'
                                        }`}
                                >
                                    {die}
                                </button>
                            ))}
                            {statChips.length > 0 && (
                                <>
                                    <span className="text-gold-dim/40 mx-1">|</span>
                                    {statChips.map(([id, val]) => {
                                        const mod = abilityMod(Number(val));
                                        const expr = `1d20${fmtMod(mod)}`;
                                        return (
                                            <button
                                                key={id}
                                                type="button"
                                                onClick={() => setDiceExpr(expr)}
                                                className={`text-[11px] px-2 py-1 rounded border font-serif uppercase transition-colors ${diceExpr === expr
                                                    ? 'bg-gold-accent/20 border-gold-accent text-gold-bright'
                                                    : 'bg-forest-base/50 border-forest-light/40 text-parchment-dim hover:border-gold-dim'
                                                    }`}
                                                title={expr}
                                            >
                                                {id} {fmtMod(mod)}
                                            </button>
                                        );
                                    })}
                                </>
                            )}
                        </div>
                        <div className="flex gap-2 items-center">
                            <input
                                type="text"
                                value={diceExpr}
                                onChange={(e) => { setDiceExpr(e.target.value); setDiceError(''); }}
                                onKeyDown={(e) => e.key === 'Enter' && handleRollDice()}
                                placeholder={primaryDie}
                                className="field-rune flex-1 px-3 py-2 text-sm font-mono"
                            />
                            <button
                                type="button"
                                onClick={() => handleRollDice()}
                                disabled={isRolling || isThinking}
                                className="btn-rune px-4 py-2 text-xs flex items-center gap-1.5"
                            >
                                <Dices size={14} /> {isRolling ? t('Rolling…') : t('Roll & Send')}
                            </button>
                        </div>
                        {diceError && (
                            <p className="text-xs text-ember font-body">{diceError}</p>
                        )}
                    </div>
                )}

                <div className="flex gap-2">
                    <button
                        type="button"
                        onClick={() => setShowDiceBar(v => !v)}
                        disabled={isThinking}
                        className={`px-3.5 py-3 rounded-lg border transition-colors flex items-center gap-1.5 ${showDiceBar
                            ? 'bg-gold-accent/20 border-gold-accent text-gold-bright'
                            : 'btn-ghost'
                            }`}
                        title={t('Roll Dice')}
                        aria-label={t('Roll Dice')}
                    >
                        <Dices size={18} />
                    </button>
                    <input
                        type="text"
                        value={inputText}
                        onChange={(e) => setInputText(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleSendText()}
                        placeholder={t('Declare your action…')}
                        className="field-rune flex-1 px-4 py-3 font-body"
                    />
                    <button
                        onClick={handleSendText}
                        disabled={isThinking}
                        className="btn-rune px-5 py-3 flex items-center gap-2"
                    >
                        <Send size={16} /> <span className="hidden sm:inline">{t('Send')}</span>
                    </button>
                </div>

                {/* Voice Controls — speech-to-text is a provider capability, and only
                    Gemini has it, so the mic stays hidden on the local backends. */}
                {canHear && (
                    <div className="flex justify-center items-center gap-4">
                        <button
                            onMouseDown={startRecording}
                            onMouseUp={stopRecording}
                            onTouchStart={startRecording}
                            onTouchEnd={stopRecording}
                            className={`p-4 rounded-full transition-all duration-300 border ${isRecording
                                ? 'bg-blood-red border-blood-red shadow-[0_0_22px_rgba(138,28,28,0.7)] scale-110'
                                : 'bg-forest-base border-gold-dim hover:border-gold-accent hover:shadow-[0_0_14px_rgba(224,149,74,0.3)]'
                                }`}
                            aria-label={t(isRecording ? 'Listening' : 'Hold to speak')}
                        >
                            {isRecording ? <Mic className="text-parchment" size={22} /> : <MicOff className="text-parchment-dim" size={22} />}
                        </button>
                        <p className="font-serif text-[10px] uppercase tracking-widest text-parchment-dim">{t(isRecording ? 'Listening…' : 'Hold to Speak')}</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default GameSession;
