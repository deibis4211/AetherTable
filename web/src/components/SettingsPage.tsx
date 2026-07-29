import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, KeyRound, Eye, EyeOff, ExternalLink, Check, HardDrive, Cloud } from 'lucide-react';
import {
    loadSettings, saveSettings, defaultsFor, isConfigured,
    PROVIDERS, providerOrder, type ProviderId,
} from '../settings';
import { useT } from '../i18n';

const SettingsPage: React.FC = () => {
    const t = useT();
    const navigate = useNavigate();
    const [settings, setSettings] = useState(loadSettings);
    const [showKey, setShowKey] = useState(false);
    const [saved, setSaved] = useState(false);

    const info = PROVIDERS[settings.provider];
    const ready = isConfigured(settings);

    // Switching backend resets model + endpoint to that backend's defaults and drops
    // the old key on purpose — one service's key must never be sent to another.
    const pickProvider = (id: ProviderId) => {
        setSettings(defaultsFor(id));
        setSaved(false);
    };

    const update = (patch: Partial<typeof settings>) => {
        setSettings(prev => ({ ...prev, ...patch }));
        setSaved(false);
    };

    const handleSave = () => {
        saveSettings(settings);
        setSaved(true);
    };

    return (
        <div className="min-h-screen rpg-bg text-parchment p-4 md:p-8 overflow-y-auto custom-scrollbar">
            <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="max-w-3xl mx-auto"
            >
                <button onClick={() => navigate('/')} className="text-parchment-dim hover:text-gold-accent flex items-center gap-2 mb-6 transition-colors">
                    <ArrowLeft size={20} /> {t('Back')}
                </button>

                <div className="panel frame-ornate p-6 md:p-8">
                    <h1 className="heading-illuminated font-serif text-3xl md:text-4xl mb-2 text-center">
                        {t('Engine Settings')}
                    </h1>
                    <p className="font-body text-parchment-dim text-center mb-8 italic">
                        {t('Choose where your story is generated. Local models are free and never leave your machine; cloud models need a key of your own.')}
                    </p>

                    {/* Backend */}
                    <h2 className="font-serif text-sm uppercase tracking-widest text-parchment mb-3">{t('Backend')}</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-8">
                        {providerOrder.map(id => {
                            const p = PROVIDERS[id];
                            const active = settings.provider === id;
                            return (
                                <button
                                    key={id}
                                    onClick={() => pickProvider(id)}
                                    className={`text-left p-4 rounded-lg border transition-all duration-200 ${active
                                        ? 'bg-forest-light/20 border-gold-accent shadow-[0_0_16px_rgba(224,149,74,0.25)]'
                                        : 'bg-forest-base/60 border-forest-light/40 hover:border-gold-dim'
                                        }`}
                                >
                                    <div className="flex items-center gap-2 mb-1">
                                        {p.needsKey
                                            ? <Cloud size={15} className={active ? 'text-gold-accent' : 'text-parchment-dim'} />
                                            : <HardDrive size={15} className={active ? 'text-gold-accent' : 'text-parchment-dim'} />}
                                        <h3 className={`font-serif text-base ${active ? 'text-gold-accent' : 'text-parchment'}`}>
                                            {t(p.label)}
                                        </h3>
                                    </div>
                                    <p className="font-body text-xs text-parchment-dim leading-relaxed">
                                        {p.needsKey ? t('Needs your API key.') : t('No key needed — runs on your machine.')}
                                    </p>
                                </button>
                            );
                        })}
                    </div>

                    {/* Credentials */}
                    <div className="space-y-5">
                        {info.needsKey && (
                            <div>
                                <label className="block text-xs text-parchment-dim uppercase tracking-widest mb-2 font-serif flex items-center gap-2">
                                    <KeyRound size={13} /> {t('API Key')}
                                </label>
                                <div className="flex gap-2">
                                    <input
                                        type={showKey ? 'text' : 'password'}
                                        value={settings.apiKey}
                                        onChange={e => update({ apiKey: e.target.value })}
                                        className="field-rune flex-1 p-3 font-body"
                                        placeholder={t('Paste your key…')}
                                        autoComplete="off"
                                        spellCheck={false}
                                    />
                                    <button
                                        onClick={() => setShowKey(!showKey)}
                                        className="btn-ghost px-3"
                                        aria-label={t(showKey ? 'Hide key' : 'Show key')}
                                        title={t(showKey ? 'Hide key' : 'Show key')}
                                    >
                                        {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                                    </button>
                                </div>
                                {info.keyUrl && (
                                    <a
                                        href={info.keyUrl}
                                        target="_blank"
                                        rel="noreferrer noopener"
                                        className="inline-flex items-center gap-1 mt-2 text-xs text-gold-accent hover:text-gold-bright underline font-body"
                                    >
                                        {t('Get a key')} <ExternalLink size={11} />
                                    </a>
                                )}
                            </div>
                        )}

                        <div>
                            <label className="block text-xs text-parchment-dim uppercase tracking-widest mb-2 font-serif">{t('Model')}</label>
                            <input
                                type="text"
                                value={settings.model}
                                onChange={e => update({ model: e.target.value })}
                                className="field-rune w-full p-3 font-body"
                                placeholder={info.model}
                                spellCheck={false}
                            />
                        </div>

                        {settings.provider !== 'gemini' && (
                            <div>
                                <label className="block text-xs text-parchment-dim uppercase tracking-widest mb-2 font-serif">{t('Endpoint')}</label>
                                <input
                                    type="text"
                                    value={settings.baseUrl}
                                    onChange={e => update({ baseUrl: e.target.value })}
                                    className="field-rune w-full p-3 font-body"
                                    placeholder={info.baseUrl}
                                    spellCheck={false}
                                />
                            </div>
                        )}

                        <p className="font-body text-sm text-parchment-dim/80 italic leading-relaxed">{t(info.hint)}</p>
                    </div>

                    <div className="mt-8 pt-5 border-t border-gold-dim/30 flex flex-col sm:flex-row gap-3">
                        <button onClick={handleSave} className="btn-rune flex-1 py-3 flex items-center justify-center gap-2">
                            {saved ? <><Check size={18} /> {t('Saved')}</> : t('Save')}
                        </button>
                        <button
                            onClick={() => { saveSettings(settings); navigate('/setup'); }}
                            disabled={!ready}
                            className="btn-rune flex-1 py-3"
                        >
                            {t('Save & Begin')}
                        </button>
                    </div>

                    <p className="mt-5 text-[11px] text-center text-parchment-dim/60 font-body leading-relaxed">
                        {t('Your key is kept in this browser only and forwarded to the model you chose. AetherTable stores no keys, and this build ships with none.')}
                    </p>
                </div>
            </motion.div>
        </div>
    );
};

export default SettingsPage;
