import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Sword, Scroll, Skull, SlidersHorizontal, TriangleAlert, RotateCcw } from 'lucide-react';
import { getActiveSystem, systemLogo } from '../theme';
import { loadSettings, isConfigured, PROVIDERS } from '../settings';
import { fetchServerSession, loadSession, saveSession, type SavedSession } from '../sessionStore';
import { useT } from '../i18n';

const LandingPage: React.FC = () => {
    const t = useT();
    const navigate = useNavigate();
    const settings = loadSettings();
    const ready = isConfigured(settings);
    const [savedSession, setSavedSession] = useState<SavedSession | null>(() => loadSession());

    useEffect(() => {
        let cancelled = false;
        fetchServerSession().then(serverSession => {
            if (cancelled || !serverSession) return;
            setSavedSession(prev => {
                if (!prev || serverSession.messages.length > prev.messages.length) {
                    saveSession(serverSession);
                    return serverSession;
                }
                return prev;
            });
        });
        return () => { cancelled = true; };
    }, []);

    return (
        <div className="min-h-screen rpg-bg text-parchment flex flex-col items-center justify-center p-8 relative overflow-hidden">
            {/* Engine bar — which model is about to narrate, and whether it can. */}
            <div className="absolute top-4 right-6 z-20 flex items-center gap-3 text-xs text-parchment-dim">
                <span className="hidden sm:inline font-body">
                    {t('Narrated by ')}<span className="text-gold-accent">{PROVIDERS[settings.provider].label.split(' — ')[0]}</span>
                </span>
                <button
                    onClick={() => navigate('/settings')}
                    className={`flex items-center gap-1 transition-colors font-serif uppercase tracking-widest text-[10px] ${ready ? 'hover:text-gold-accent' : 'text-ember'}`}
                    title={t('Engine Settings')}
                >
                    {ready ? <SlidersHorizontal size={14} /> : <TriangleAlert size={14} />}
                    {t(ready ? 'Settings' : 'API key required')}
                </button>
            </div>

            <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 1 }}
                className="z-10 text-center max-w-4xl"
            >
                <img src={systemLogo(getActiveSystem())} alt="AetherTable emblem" className="w-28 h-28 md:w-36 md:h-36 mx-auto mb-6 candle-glow drop-shadow-[0_6px_22px_rgba(0,0,0,0.55)]" />
                <p className="divider-ornament font-serif uppercase tracking-[0.3em] text-xs mb-6 max-w-xs mx-auto">{t('The Unwritten Realm')}</p>
                <h1 className="heading-illuminated font-display text-6xl md:text-8xl font-bold mb-5 tracking-tight">
                    AetherTable
                </h1>
                <p className="font-body text-xl md:text-2xl text-parchment-dim mb-14 italic">
                    {t('Where an unsleeping intelligence weaves your legend, turn by turn.')}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-14">
                    <FeatureCard icon={<Sword size={34} />} title={t('Dynamic Combat')} desc={t('Visceral descriptions and tactical depth, narrated in the moment.')} />
                    <FeatureCard icon={<Scroll size={34} />} title={t('Infinite Stories')} desc={t('No two adventures alike. The world remembers and evolves with you.')} />
                    <FeatureCard icon={<Skull size={34} />} title={t('Lethal Stakes')} desc={t('True peril awaits. Your choices — and your dice — decide your fate.')} />
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                    {ready && savedSession && (
                        <motion.button
                            whileHover={{ scale: 1.04 }}
                            whileTap={{ scale: 0.96 }}
                            onClick={() => navigate('/game', { state: { resume: true } })}
                            className="btn-rune px-10 py-4 text-xl flex items-center gap-3"
                        >
                            <RotateCcw size={20} />
                            <span>
                                {t('Continue Campaign')}
                                {savedSession.character?.name ? ` · ${savedSession.character.name}` : ''}
                            </span>
                        </motion.button>
                    )}
                    <motion.button
                        whileHover={{ scale: 1.04 }}
                        whileTap={{ scale: 0.96 }}
                        onClick={() => navigate(ready ? '/setup' : '/settings')}
                        className={`${ready && savedSession ? 'btn-ghost px-8 py-4 text-lg' : 'btn-rune px-12 py-4 text-2xl'}`}
                    >
                        {t(ready ? (savedSession ? 'New Campaign' : 'Enter the Realm') : 'Choose Your Engine')}
                    </motion.button>
                </div>

                {!ready && (
                    <p className="font-body text-sm text-parchment-dim/70 mt-5 italic max-w-md mx-auto">
                        {t('This build carries no API key. Bring your own — or point it at a model running on your own machine, free.')}
                    </p>
                )}
            </motion.div>
        </div>
    );
};

const FeatureCard: React.FC<{ icon: React.ReactNode, title: string, desc: string }> = ({ icon, title, desc }) => (
    <div className="panel p-6 text-center transition-transform duration-300 hover:-translate-y-1">
        <div className="text-gold-accent mb-4 flex justify-center candle-glow">{icon}</div>
        <h3 className="font-serif text-xl text-gold-accent mb-2">{title}</h3>
        <p className="font-body text-parchment-dim leading-relaxed">{desc}</p>
    </div>
);

export default LandingPage;
