import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
    BookMarked, FileText, X, Copy, Check, Download, RefreshCw, Sparkles, TriangleAlert,
} from 'lucide-react';
import { API_BASE } from '../config';
import type { Settings } from '../settings';
import type { SavedMessage } from '../sessionStore';
import type { SheetCharacter } from './CharacterSheet';
import { useT } from '../i18n';

type RecapMode = 'quick' | 'book';

interface StoryRecapModalProps {
    open: boolean;
    onClose: () => void;
    messages: SavedMessage[];
    character: SheetCharacter | null;
    worldNotes: string;
    rpgSystem: string;
    settings: Settings;
}

function renderInline(text: string): React.ReactNode[] {
    const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    return parts.map((part, idx) => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
            return <strong key={idx} className="font-semibold text-ink">{part.slice(2, -2)}</strong>;
        }
        if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
            return <em key={idx} className="italic">{part.slice(1, -1)}</em>;
        }
        return <React.Fragment key={idx}>{part}</React.Fragment>;
    });
}

function MarkdownView({ content }: { content: string }) {
    const blocks = content.replace(/\r\n/g, '\n').split(/\n{2,}/);
    return (
        <div className="space-y-3.5 text-ink font-body text-[1rem] leading-relaxed">
            {blocks.map((rawBlock, i) => {
                const block = rawBlock.trim();
                if (!block) return null;

                if (block.startsWith('# ')) {
                    return (
                        <h1 key={i} className="font-display text-2xl md:text-3xl font-bold text-ink border-b border-[rgba(42,32,22,0.2)] pb-2 pt-1">
                            {renderInline(block.slice(2).trim())}
                        </h1>
                    );
                }
                if (block.startsWith('## ')) {
                    return (
                        <h2 key={i} className="font-serif text-lg md:text-xl font-semibold text-blood-red pt-3 border-b border-[rgba(42,32,22,0.12)] pb-1">
                            {renderInline(block.slice(3).trim())}
                        </h2>
                    );
                }
                if (block.startsWith('### ')) {
                    return (
                        <h3 key={i} className="font-serif text-base font-semibold text-ink pt-2">
                            {renderInline(block.slice(4).trim())}
                        </h3>
                    );
                }

                const lines = block.split('\n').map(l => l.trim()).filter(Boolean);
                const isBulletList = lines.every(l => /^[-*•]\s+/.test(l));
                if (isBulletList) {
                    return (
                        <ul key={i} className="list-disc pl-5 space-y-1.5">
                            {lines.map((l, j) => (
                                <li key={j}>{renderInline(l.replace(/^[-*•]\s+/, ''))}</li>
                            ))}
                        </ul>
                    );
                }

                const isOrderedList = lines.every(l => /^\d+\.\s+/.test(l));
                if (isOrderedList) {
                    return (
                        <ol key={i} className="list-decimal pl-5 space-y-1.5">
                            {lines.map((l, j) => (
                                <li key={j}>{renderInline(l.replace(/^\d+\.\s+/, ''))}</li>
                            ))}
                        </ol>
                    );
                }

                return (
                    <p key={i} className="whitespace-pre-wrap">
                        {renderInline(block)}
                    </p>
                );
            })}
        </div>
    );
}

const StoryRecapModal: React.FC<StoryRecapModalProps> = ({
    open,
    onClose,
    messages,
    character,
    worldNotes,
    rpgSystem,
    settings,
}) => {
    const t = useT();
    const [mode, setMode] = useState<RecapMode>('quick');
    const [results, setResults] = useState<Record<RecapMode, string>>({ quick: '', book: '' });
    const [loadingMode, setLoadingMode] = useState<RecapMode | null>(null);
    const [error, setError] = useState('');
    const [copied, setCopied] = useState(false);

    if (!open) return null;

    const storyMessages = messages.filter(m => m.role === 'user' || m.role === 'ai');
    const currentText = results[mode];
    const isLoading = loadingMode !== null;

    const handleGenerate = async (targetMode: RecapMode = mode) => {
        if (storyMessages.length === 0 || isLoading) return;
        setMode(targetMode);
        setError('');
        setLoadingMode(targetMode);
        try {
            const res = await fetch(`${API_BASE}/api/summarize-story`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    mode: targetMode,
                    history: storyMessages.map(m => ({ role: m.role, content: m.text })),
                    character,
                    worldNotes,
                    rpgSystem,
                    settings,
                }),
            });
            const data = res.ok ? await res.json() : null;
            if (!data || data.error) {
                setError(data?.error || t('The engine could not be reached.'));
                return;
            }
            setResults(prev => ({ ...prev, [targetMode]: data.content || '' }));
        } catch {
            setError(t('The engine could not be reached.'));
        } finally {
            setLoadingMode(null);
        }
    };

    const handleCopy = async () => {
        if (!currentText) return;
        try {
            await navigator.clipboard.writeText(currentText);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
        } catch {
            // Clipboard unavailable
        }
    };

    const handleDownload = () => {
        if (!currentText) return;
        const slug = (character?.name || 'campaign')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '') || 'campaign';
        const suffix = mode === 'book' ? 'chronicle' : 'recap';
        const blob = new Blob([currentText], { type: 'text/markdown;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slug}-${suffix}.md`;
        a.click();
        URL.revokeObjectURL(url);
    };

    return (
        <div
            className="absolute inset-0 z-30 flex items-center justify-center bg-black/70 p-3 md:p-6"
            onClick={onClose}
        >
            <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className="w-full max-w-3xl max-h-full panel frame-ornate p-5 md:p-6 flex flex-col gap-4 overflow-hidden"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="flex items-start justify-between gap-4 pb-3 border-b border-gold-dim/30">
                    <div>
                        <h2 className="font-serif text-lg md:text-xl text-gold-accent flex items-center gap-2">
                            <BookMarked size={18} /> {t('Story Chronicle & Recap')}
                        </h2>
                        <p className="font-body text-xs text-parchment-dim/80 italic mt-0.5">
                            {t('Generated outside the DM chat — never alters or interrupts your live session.')}
                        </p>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-parchment-dim hover:text-gold-accent p-1"
                        aria-label={t('Close chronicle')}
                    >
                        <X size={18} />
                    </button>
                </div>

                {/* Mode selector */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <button
                        type="button"
                        onClick={() => { setMode('quick'); setError(''); }}
                        className={`text-left p-3 rounded-lg border transition-colors ${mode === 'quick'
                            ? 'bg-gold-accent/15 border-gold-accent text-parchment'
                            : 'bg-forest-dark/60 border-gold-dim/30 text-parchment-dim hover:border-gold-dim'
                            }`}
                    >
                        <div className="flex items-center gap-2 font-serif text-xs uppercase tracking-widest text-gold-accent">
                            <FileText size={14} /> {t('Quick Recap')}
                        </div>
                        <p className="font-body text-xs text-parchment-dim/80 mt-1">
                            {t('Structured summary of key events, allies, gear & open threads.')}
                        </p>
                    </button>

                    <button
                        type="button"
                        onClick={() => { setMode('book'); setError(''); }}
                        className={`text-left p-3 rounded-lg border transition-colors ${mode === 'book'
                            ? 'bg-gold-accent/15 border-gold-accent text-parchment'
                            : 'bg-forest-dark/60 border-gold-dim/30 text-parchment-dim hover:border-gold-dim'
                            }`}
                    >
                        <div className="flex items-center gap-2 font-serif text-xs uppercase tracking-widest text-gold-accent">
                            <BookMarked size={14} /> {t('Full Story (Book)')}
                        </div>
                        <p className="font-body text-xs text-parchment-dim/80 mt-1">
                            {t('Complete literary retelling divided into titled chapters.')}
                        </p>
                    </button>
                </div>

                {/* Action toolbar */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                        type="button"
                        onClick={() => handleGenerate(mode)}
                        disabled={isLoading || storyMessages.length === 0}
                        className="btn-rune px-4 py-2 text-xs flex items-center gap-2 disabled:opacity-45"
                    >
                        {isLoading ? (
                            <RefreshCw size={13} className="animate-spin" />
                        ) : currentText ? (
                            <RefreshCw size={13} />
                        ) : (
                            <Sparkles size={13} />
                        )}
                        {loadingMode === 'book'
                            ? t('Writing chapters…')
                            : loadingMode === 'quick'
                                ? t('Summarizing story…')
                                : currentText
                                    ? t('Regenerate')
                                    : mode === 'book'
                                        ? t('Write Book Chronicle')
                                        : t('Generate Quick Recap')}
                    </button>

                    {currentText && (
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={handleCopy}
                                className="btn-ghost text-[11px] px-3 py-1.5 flex items-center gap-1.5"
                            >
                                {copied ? <Check size={13} className="text-forest-light" /> : <Copy size={13} />}
                                {copied ? t('Copied') : t('Copy')}
                            </button>
                            <button
                                type="button"
                                onClick={handleDownload}
                                className="btn-ghost text-[11px] px-3 py-1.5 flex items-center gap-1.5"
                            >
                                <Download size={13} /> {t('Download .md')}
                            </button>
                        </div>
                    )}
                </div>

                {error && (
                    <div className="p-3 rounded-lg bg-blood-red/15 border border-blood-red/60 text-xs text-parchment-dim flex items-center gap-2">
                        <TriangleAlert size={14} className="text-ember shrink-0" />
                        <span>{error}</span>
                    </div>
                )}

                {/* Output area */}
                <div className="flex-1 min-h-[220px] overflow-y-auto pr-1 custom-scrollbar">
                    {storyMessages.length === 0 ? (
                        <div className="h-full flex items-center justify-center text-center p-6 text-parchment-dim/70 font-body italic">
                            {t('Play at least one turn before generating a story recap.')}
                        </div>
                    ) : loadingMode === mode ? (
                        <div className="panel-parchment p-6 animate-pulse space-y-3">
                            <div className="h-5 w-1/2 bg-[rgba(42,32,22,0.15)] rounded" />
                            <div className="h-3.5 w-full bg-[rgba(42,32,22,0.12)] rounded" />
                            <div className="h-3.5 w-11/12 bg-[rgba(42,32,22,0.12)] rounded" />
                            <div className="h-3.5 w-4/5 bg-[rgba(42,32,22,0.12)] rounded" />
                        </div>
                    ) : currentText ? (
                        <div className="panel-parchment p-5 md:p-7">
                            <MarkdownView content={currentText} />
                        </div>
                    ) : (
                        <div className="h-full flex flex-col items-center justify-center text-center p-8 border border-dashed border-gold-dim/30 rounded-lg text-parchment-dim/75 font-body italic gap-2">
                            {mode === 'book' ? <BookMarked size={28} className="text-gold-dim/60" /> : <FileText size={28} className="text-gold-dim/60" />}
                            <p className="max-w-md text-sm">
                                {mode === 'book'
                                    ? t('Turn your entire campaign so far into a chapter-by-chapter book you can read, copy, or download.')
                                    : t('Generate a fast structured recap of everything that happened — great for catching up or starting a new Act.')}
                            </p>
                        </div>
                    )}
                </div>
            </motion.div>
        </div>
    );
};

export default StoryRecapModal;
