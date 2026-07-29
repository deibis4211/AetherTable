import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Mic, MicOff, Volume2, VolumeX, Send, ScrollText, X, TriangleAlert } from 'lucide-react';
import { motion } from 'framer-motion';
import CharacterSheet, { type SheetCharacter } from './CharacterSheet';
import { wsUrl } from '../config';
import { loadSettings, PROVIDERS } from '../settings';
import { setActiveSystem, systemLogo } from '../theme';
import { useT } from '../i18n';

const SYSTEM_LABELS: Record<string, string> = {
    dnd5e: 'D&D 5e', coc: 'Call of Cthulhu', enigma: 'Enigma of Fear', pathfinder: 'Pathfinder 2e', cyberpunk: 'Cyberpunk RED',
};

interface GameSessionProps {
    aiRole?: 'dm' | 'player';
    rpgSystem?: string;
    character?: SheetCharacter | null;
}

const GameSession: React.FC<GameSessionProps> = ({ aiRole: propAiRole = 'dm', rpgSystem: propRpgSystem = 'dnd5e', character: propCharacter }) => {
    const t = useT();
    const location = useLocation();
    const navigate = useNavigate();
    const { aiRole = propAiRole, rpgSystem = propRpgSystem, character = propCharacter } = location.state || {};
    const [isRecording, setIsRecording] = useState(false);
    const [connectionStatus, setConnectionStatus] = useState<'connected' | 'disconnected' | 'connecting'>('disconnected');
    const [messages, setMessages] = useState<{ role: string, text: string }[]>([]);
    const [inputText, setInputText] = useState('');
    // Muted by default: speech costs a round-trip to gTTS, and text is the honest default.
    const [isMuted, setIsMuted] = useState(true);
    const [showSheet, setShowSheet] = useState(false);

    // Read once per mount — the settings screen is a separate route, so coming back
    // from it remounts this component with the fresh provider and key.
    const [settings] = useState(loadSettings);
    const canHear = PROVIDERS[settings.provider].voice;

    useEffect(() => {
        setActiveSystem(rpgSystem);
    }, [rpgSystem]);

    const wsRef = useRef<WebSocket | null>(null);
    const mediaRecorderRef = useRef<MediaRecorder | null>(null);
    const audioChunksRef = useRef<Blob[]>([]);
    const isMutedRef = useRef(isMuted);

    useEffect(() => {
        isMutedRef.current = isMuted;
    }, [isMuted]);

    useEffect(() => {
        const ws = new WebSocket(wsUrl('/ws'));

        ws.onopen = () => setConnectionStatus('connected');
        ws.onclose = () => setConnectionStatus('disconnected');
        ws.onerror = (event) => console.error('WebSocket error:', event);

        ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data.type === 'transcription') {
                    setMessages(prev => [...prev, { role: 'user', text: data.content }]);
                } else if (data.type === 'text_response') {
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
                    setMessages(prev => [...prev, { role: 'error', text: data.content }]);
                }
            } catch {
                // Fallback for plain text
                setMessages(prev => [...prev, { role: 'ai', text: event.data }]);
            }
        };

        wsRef.current = ws;

        return () => {
            ws.close();
        };
    }, []);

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
        settings,          // provider + key travel with every turn; nothing is stored server-side
        ...extra,
    });

    const sendAudio = (blob: Blob) => {
        if (wsRef.current?.readyState === WebSocket.OPEN) {
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64Audio = (reader.result as string).split(',')[1];
                wsRef.current?.send(turnPayload({ type: 'audio_input', content: base64Audio }));
            };
            reader.readAsDataURL(blob);
            // The real transcription comes back over the socket and is rendered then.
        }
    };

    const handleSendText = () => {
        if (!inputText.trim()) return;

        if (wsRef.current?.readyState !== WebSocket.OPEN) {
            setMessages(prev => [...prev, { role: 'error', text: t('Connection lost. Is the engine running on the other end?') }]);
            return;
        }

        setMessages(prev => [...prev, { role: 'user', text: inputText }]);
        wsRef.current.send(turnPayload({ type: 'message', content: inputText }));
        setInputText('');
    };

    const narratorName = aiRole === 'player' && character?.name ? character.name : t('The Dungeon Master');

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
            {/* Header / Status */}
            <div className="flex flex-wrap gap-2 justify-between items-center mb-4 text-[11px] uppercase tracking-widest border-b border-gold-dim/30 pb-3">
                <div className="flex items-center gap-2 text-parchment-dim">
                    <img src={systemLogo(rpgSystem)} alt="" className="w-6 h-6 -my-1 mr-1" />
                    <span className={`w-2 h-2 rounded-full ${connectionStatus === 'connected'
                        ? 'bg-forest-light shadow-[0_0_8px_2px_rgba(74,122,74,0.7)]'
                        : 'bg-blood-red shadow-[0_0_8px_2px_rgba(138,28,28,0.7)]'}`}></span>
                    <span className="font-serif">{t(connectionStatus === 'connected' ? 'Attuned' : connectionStatus === 'connecting' ? 'Attuning…' : 'Severed')}</span>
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
                {messages.length === 0 && (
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
                                <p className="narration font-body text-[1.05rem] leading-relaxed text-ink">{msg.text}</p>
                            </div>
                        ) : msg.role === 'error' ? (
                            <div className="p-4 rounded-lg bg-blood-red/15 border border-blood-red/60">
                                <p className="font-serif text-[10px] uppercase tracking-widest text-ember mb-1 flex items-center gap-1.5">
                                    <TriangleAlert size={12} /> {t('The aether refuses')}
                                </p>
                                <p className="font-body text-sm leading-relaxed text-parchment-dim">{msg.text}</p>
                                <button onClick={() => navigate('/settings')} className="mt-2 text-xs text-gold-accent hover:text-gold-bright underline font-body">
                                    {t('Engine Settings')}
                                </button>
                            </div>
                        ) : (
                            <div className="p-4 rounded-lg bg-forest-base/70 border border-forest-light shadow-lg">
                                <p className="font-serif text-[10px] uppercase tracking-widest text-gold-accent/70 mb-1">{t('You')}</p>
                                <p className="font-body text-[1.02rem] leading-relaxed text-parchment">{msg.text}</p>
                            </div>
                        )}
                    </motion.div>
                ))}
            </div>

            {/* Controls */}
            <div className="flex flex-col gap-3 pt-4 border-t border-gold-dim/30">
                <div className="flex gap-2">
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
