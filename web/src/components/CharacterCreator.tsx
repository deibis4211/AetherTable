import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { rpgSystems, type RPGSystemDefinition } from '../data/rpgSystems';
import { API_BASE } from '../config';
import { loadSettings } from '../settings';
import { saveSession } from '../sessionStore';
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
import { Dice5, Save, ArrowLeft, Wand2, User, Shield, Upload, Download, FolderOpen, FileDown } from 'lucide-react';
import { useT } from '../i18n';

const CharacterCreator: React.FC = () => {
    const t = useT();
    const navigate = useNavigate();
    const location = useLocation();
    const { rpgSystem: systemId, aiRole } = location.state || { rpgSystem: 'dnd5e', aiRole: 'player' };

    const system: RPGSystemDefinition = rpgSystems[systemId] || rpgSystems['dnd5e'];

    const [charName, setCharName] = useState('');
    const [charClass, setCharClass] = useState('');
    const [charRace, setCharRace] = useState('');
    const [charBackstory, setCharBackstory] = useState('');
    const [charNotes, setCharNotes] = useState('');
    const [worldNotes, setWorldNotes] = useState('');
    const [dmInstructions, setDmInstructions] = useState('');
    const [stats, setStats] = useState<Record<string, number>>({});
    const [isGenerating, setIsGenerating] = useState(false);
    const [genError, setGenError] = useState('');
    const [loreFiles, setLoreFiles] = useState<LoreFileMeta[]>([]);
    const [selectedLoreFile, setSelectedLoreFile] = useState('');
    const [loreStatus, setLoreStatus] = useState('');
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    useEffect(() => {
        setActiveSystem(system.id);
    }, [system.id]);

    useEffect(() => {
        fetchLoreFiles().then(files => {
            setLoreFiles(files);
            if (files.length > 0) setSelectedLoreFile(files[0].filename);
        });
    }, []);

    const applyLoreMarkdown = (md: string, sourceLabel: string) => {
        const parsed = parseLoreMarkdown(md);
        if (parsed.name) setCharName(parsed.name);
        if (parsed.charClass && (!system.classes || system.classes.includes(parsed.charClass))) {
            setCharClass(parsed.charClass);
        }
        if (parsed.charRace && (!system.races || system.races.includes(parsed.charRace))) {
            setCharRace(parsed.charRace);
        }
        if (parsed.stats) {
            setStats(prev => {
                const next = { ...prev };
                system.stats.forEach(s => {
                    const v = parsed.stats?.[s.id.toLowerCase()];
                    if (typeof v === 'number' && !Number.isNaN(v)) {
                        next[s.id] = Math.min(s.max, Math.max(s.min, v));
                    }
                });
                return next;
            });
        }
        if (parsed.backstory !== undefined) setCharBackstory(parsed.backstory);
        if (parsed.notes !== undefined) setCharNotes(parsed.notes);
        if (parsed.worldNotes !== undefined) setWorldNotes(parsed.worldNotes);
        if (parsed.dmInstructions !== undefined) setDmInstructions(parsed.dmInstructions);
        setLoreStatus(`${t('Loaded')}: ${sourceLabel}`);
    };

    const handleLoadServerLore = async (filename: string) => {
        if (!filename) return;
        setLoreStatus('');
        const res = await fetchLoreFile(filename);
        if (res.error) {
            setLoreStatus(res.error);
            return;
        }
        applyLoreMarkdown(res.content || '', filename);
    };

    const handleImportLocalMd = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const text = await file.text();
        applyLoreMarkdown(text, file.name);
        e.target.value = '';
    };

    const buildCurrentLoreMd = () => serializeLoreMarkdown({
        name: charName,
        charClass,
        charRace,
        stats,
        backstory: charBackstory,
        notes: charNotes,
        worldNotes,
        dmInstructions,
    });

    const handleSaveLoreToServer = async () => {
        const filename = selectedLoreFile || defaultLoreFilename(charName);
        const res = await saveLoreFileToServer(filename, buildCurrentLoreMd());
        if (res.error) {
            setLoreStatus(res.error);
            return;
        }
        const savedName = res.filename || filename;
        setSelectedLoreFile(savedName);
        setLoreStatus(`${t('Saved to server')}: saves/${savedName}`);
        fetchLoreFiles().then(setLoreFiles);
    };

    const handleDownloadLoreMd = () => {
        const filename = selectedLoreFile || defaultLoreFilename(charName);
        downloadMarkdownFile(filename, buildCurrentLoreMd());
        setLoreStatus(`${t('Downloaded')}: ${filename}`);
    };

    // Initialize stats with min values
    useEffect(() => {
        const initialStats: Record<string, number> = {};
        system.stats.forEach(stat => {
            initialStats[stat.id] = stat.min;
        });
        setStats(initialStats);

        // Set default class/race if available
        if (system.classes && system.classes.length > 0) setCharClass(system.classes[0]);
        if (system.races && system.races.length > 0) setCharRace(system.races[0]);
    }, [system]);

    const handleStatChange = (id: string, value: number) => {
        setStats(prev => ({
            ...prev,
            [id]: value
        }));
    };

    const handleSave = async () => {
        const character = {
            name: charName,
            system: system.id,
            class: charClass,
            race: charRace,
            backstory: charBackstory.trim(),
            notes: charNotes.trim(),
            stats: stats,
        };
        try {
            await fetch(`${API_BASE}/api/session/archive`, { method: 'POST' });
        } catch {
            // Best-effort archive of previous disk save
        }
        saveSession({
            aiRole,
            rpgSystem: system.id,
            character,
            messages: [],
            worldNotes: worldNotes.trim(),
            dmInstructions: dmInstructions.trim(),
        });
        navigate('/game', { state: { fresh: true } });
    };

    const handleAutoGenerate = async () => {
        setIsGenerating(true);
        setGenError('');
        try {
            const response = await fetch(`${API_BASE}/api/generate-character`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    system: system.id,
                    classes: system.classes,
                    races: system.races,
                    stats: system.stats,
                    settings: loadSettings(),   // your provider + key, straight from the browser
                })
            });

            const data = response.ok ? await response.json() : null;
            if (!data) {
                setGenError(t('The engine could not be reached.'));
            } else if (data.error) {
                // Provider could not be built — missing key, or a local server that's down.
                setGenError(data.error);
            } else {
                setCharName(data.name);
                if (data.class) setCharClass(data.class);
                if (data.race) setCharRace(data.race);
                if (data.backstory) setCharBackstory(data.backstory);
                if (data.stats) setStats(data.stats);
            }
        } catch (error) {
            console.error("Error generating character:", error);
            setGenError(t('The engine could not be reached.'));
        } finally {
            setIsGenerating(false);
        }
    };

    // Auto-generate on mount if AI is the player
    useEffect(() => {
        if (aiRole === 'player' && !charName) {
            handleAutoGenerate();
        }
    }, [aiRole]);

    const isAiPlayer = aiRole === 'player';

    return (
        <div className="min-h-screen rpg-bg text-parchment p-4 md:p-8 overflow-y-auto custom-scrollbar">
            <div className="max-w-4xl mx-auto">
                {/* Header */}
                <div className="flex items-center justify-between mb-8 border-b border-forest-light pb-4">
                    <button onClick={() => navigate('/setup')} className="text-parchment-dim hover:text-gold-accent flex items-center gap-2 transition-colors">
                        <ArrowLeft size={20} /> {t('Back')}
                    </button>
                    <div className="text-center flex flex-col items-center">
                        <img src={systemLogo(system.id)} alt="" className="w-14 h-14 mb-2 drop-shadow-[0_3px_10px_rgba(0,0,0,0.5)]" />
                        <h1 className="text-3xl font-bold text-gold-accent">
                            {t(isAiPlayer ? "Review AI Character" : "Create Your Hero")}
                        </h1>
                        <p className="text-sm text-parchment-dim mt-1">
                            {isAiPlayer ? t("The AI has proposed a character. Edit and Approve.") : `${t('System')}: ${system.name}`}
                        </p>
                    </div>
                    <div className="w-8"></div>
                </div>

                {/* Lore & DM Rules (.md) preset bar */}
                <div className="panel p-4 mb-6 flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs font-serif uppercase tracking-widest text-gold-accent">
                            <FolderOpen size={14} /> {t('Lore & Rules Presets (.md)')}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept=".md,.markdown,.txt"
                                onChange={handleImportLocalMd}
                                className="hidden"
                            />
                            <button
                                type="button"
                                onClick={() => fileInputRef.current?.click()}
                                className="btn-ghost text-[11px] px-3 py-1.5 flex items-center gap-1.5"
                            >
                                <Upload size={13} /> {t('Import .md')}
                            </button>
                            <button
                                type="button"
                                onClick={handleSaveLoreToServer}
                                className="btn-ghost text-[11px] px-3 py-1.5 flex items-center gap-1.5"
                                title={t('Save current character, lore & DM rules into saves/ on the server')}
                            >
                                <FileDown size={13} /> {t('Save .md to Server')}
                            </button>
                            <button
                                type="button"
                                onClick={handleDownloadLoreMd}
                                className="btn-ghost text-[11px] px-3 py-1.5 flex items-center gap-1.5"
                            >
                                <Download size={13} /> {t('Download .md')}
                            </button>
                        </div>
                    </div>

                    {loreFiles.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2">
                            <select
                                value={selectedLoreFile}
                                onChange={(e) => setSelectedLoreFile(e.target.value)}
                                className="flex-1 min-w-[200px] bg-forest-base border border-forest-light text-parchment px-3 py-1.5 rounded text-xs focus:outline-none focus:border-gold-accent"
                            >
                                {loreFiles.map(f => (
                                    <option key={f.filename} value={f.filename}>
                                        {f.filename}
                                    </option>
                                ))}
                            </select>
                            <button
                                type="button"
                                onClick={() => handleLoadServerLore(selectedLoreFile)}
                                className="btn-rune text-[11px] px-4 py-1.5"
                            >
                                {t('Load Preset')}
                            </button>
                        </div>
                    )}

                    {loreStatus && (
                        <p className="text-xs font-body italic text-gold-accent/90">{loreStatus}</p>
                    )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                    {/* Left Column: Identity & Actions */}
                    <div className="md:col-span-1 space-y-6">
                        <div className="panel p-6 space-y-4">
                            <div>
                                <label className="block text-sm text-parchment-dim mb-2 uppercase tracking-widest">{t('Name')}</label>
                                <input
                                    type="text"
                                    value={charName}
                                    onChange={(e) => setCharName(e.target.value)}
                                    className="w-full bg-forest-base border border-forest-light text-parchment p-3 rounded focus:outline-none focus:border-gold-accent text-lg font-bold"
                                    placeholder={t('Enter Name...')}
                                />
                            </div>

                            {system.races && (
                                <div>
                                    <label className="block text-sm text-parchment-dim mb-2 uppercase tracking-widest flex items-center gap-2"><User size={14} /> {t(system.raceLabel || 'Race')}</label>
                                    <select
                                        value={charRace}
                                        onChange={(e) => setCharRace(e.target.value)}
                                        className="w-full bg-forest-base border border-forest-light text-parchment p-2 rounded focus:outline-none focus:border-gold-accent"
                                    >
                                        {system.races.map(r => <option key={r} value={r}>{t(r)}</option>)}
                                    </select>
                                </div>
                            )}

                            {system.classes && (
                                <div>
                                    <label className="block text-sm text-parchment-dim mb-2 uppercase tracking-widest flex items-center gap-2"><Shield size={14} /> {t(system.classLabel)}</label>
                                    <select
                                        value={charClass}
                                        onChange={(e) => setCharClass(e.target.value)}
                                        className="w-full bg-forest-base border border-forest-light text-parchment p-2 rounded focus:outline-none focus:border-gold-accent"
                                    >
                                        {system.classes.map(c => <option key={c} value={c}>{t(c)}</option>)}
                                    </select>
                                </div>
                            )}

                            <div>
                                <label className="block text-sm text-parchment-dim mb-2 uppercase tracking-widest">{t('Backstory')}</label>
                                <textarea
                                    rows={3}
                                    value={charBackstory}
                                    onChange={(e) => setCharBackstory(e.target.value)}
                                    className="w-full bg-forest-base border border-forest-light text-parchment p-3 rounded focus:outline-none focus:border-gold-accent text-sm leading-relaxed resize-y"
                                    placeholder={t('Origin, secrets, personality, goals…')}
                                />
                            </div>

                            <div>
                                <label className="block text-sm text-parchment-dim mb-2 uppercase tracking-widest">{t('Character Extra Details')}</label>
                                <textarea
                                    rows={2}
                                    value={charNotes}
                                    onChange={(e) => setCharNotes(e.target.value)}
                                    className="w-full bg-forest-base border border-forest-light text-parchment p-3 rounded focus:outline-none focus:border-gold-accent text-sm leading-relaxed resize-y"
                                    placeholder={t('Inventory, special abilities, curses, contacts, flaws…')}
                                />
                            </div>

                            <div>
                                <label className="block text-sm text-parchment-dim mb-2 uppercase tracking-widest">{t('World & Lore')}</label>
                                <textarea
                                    rows={2}
                                    value={worldNotes}
                                    onChange={(e) => setWorldNotes(e.target.value)}
                                    className="w-full bg-forest-base border border-forest-light text-parchment p-3 rounded focus:outline-none focus:border-gold-accent text-sm leading-relaxed resize-y"
                                    placeholder={t('Setting, factions, cities, NPCs, world rules…')}
                                />
                            </div>

                            <div>
                                <label className="block text-sm text-parchment-dim mb-2 uppercase tracking-widest">{t('DM Instructions')}</label>
                                <textarea
                                    rows={2}
                                    value={dmInstructions}
                                    onChange={(e) => setDmInstructions(e.target.value)}
                                    className="w-full bg-forest-base border border-forest-light text-parchment p-3 rounded focus:outline-none focus:border-gold-accent text-sm leading-relaxed resize-y"
                                    placeholder={t('e.g. Always narrate in Spanish, gritty tone, ask me to roll instead of rolling for me…')}
                                />
                            </div>
                        </div>

                        <button
                            onClick={handleAutoGenerate}
                            disabled={isGenerating}
                            className="w-full py-4 bg-purple-900/50 border border-purple-500 text-purple-200 hover:bg-purple-800/50 rounded-lg flex items-center justify-center gap-2 transition-all"
                        >
                            {isGenerating ? <span className="animate-pulse">{t('Conjuring...')}</span> : <><Wand2 size={20} /> {t(isAiPlayer ? "Regenerate" : "Auto-Generate (AI)")}</>}
                        </button>

                        {genError && (
                            <div className="p-3 rounded border border-blood-red/60 bg-blood-red/15">
                                <p className="font-body text-xs text-parchment-dim leading-relaxed">{genError}</p>
                                <button onClick={() => navigate('/settings')} className="mt-1 text-xs text-gold-accent hover:text-gold-bright underline font-body">
                                    {t('Engine Settings')}
                                </button>
                            </div>
                        )}

                        <button
                            onClick={handleSave}
                            disabled={!charName}
                            className="btn-rune w-full py-4 flex items-center justify-center gap-2"
                        >
                            <Save size={20} /> {t(isAiPlayer ? "Approve & Start" : "Save & Embark")}
                        </button>
                    </div>

                    {/* Right Column: Stats */}
                    <div className="md:col-span-2">
                        <div className="panel p-6">
                            <h2 className="text-xl font-bold text-parchment mb-6 flex items-center gap-2">
                                <Dice5 className="text-gold-dim" /> {t('Attributes')}
                            </h2>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                {system.stats.map(stat => (
                                    <div key={stat.id} className="bg-forest-base p-4 rounded border border-forest-light/50 hover:border-gold-dim transition-colors">
                                        <div className="flex justify-between items-center mb-2">
                                            <label className="font-bold text-gold-accent">{t(stat.name)}</label>
                                            <span className="text-2xl font-mono">{stats[stat.id] || stat.min}</span>
                                        </div>
                                        <input
                                            type="range"
                                            min={stat.min}
                                            max={stat.max}
                                            value={stats[stat.id] || stat.min}
                                            onChange={(e) => handleStatChange(stat.id, parseInt(e.target.value))}
                                            className="w-full accent-gold-accent cursor-pointer"
                                        />
                                        {stat.description && (
                                            <p className="text-xs text-parchment-dim mt-2 italic">{t(stat.description)}</p>
                                        )}
                                    </div>
                                ))}
                            </div>

                            {system.derived.length > 0 && (
                                <div className="mt-6 pt-4 border-t border-forest-light/40">
                                    <p className="font-serif text-xs uppercase tracking-widest text-parchment-dim mb-3">{t('Derived')}</p>
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                                        {system.derived.map(d => (
                                            <div key={d.id} className="bg-forest-base/60 border border-forest-light/40 rounded p-2 text-center" title={d.description}>
                                                <div className="font-serif text-[10px] uppercase tracking-wider text-parchment-dim truncate">{t(d.name)}</div>
                                                <div className="font-serif text-xl text-gold-bright leading-none mt-1">{d.compute(stats, { charClass })}</div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {system.statGen && (
                                <p className="mt-4 text-[11px] text-parchment-dim/70 italic font-body">{t(system.statGen)}</p>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default CharacterCreator;
