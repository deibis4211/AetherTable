import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Bot, BookOpen } from 'lucide-react';
import { rpgSystems, rpgSystemOrder } from '../data/rpgSystems';
import { setActiveSystem, getActiveSystem, systemLogo } from '../theme';
import { useT } from '../i18n';

const SetupPage: React.FC = () => {
    const t = useT();
    const navigate = useNavigate();
    const [aiRole, setAiRole] = useState<'dm' | 'player'>('dm');
    const [rpgSystem, setRpgSystem] = useState<string>(getActiveSystem());
    const selected = rpgSystems[rpgSystem];

    useEffect(() => {
        setActiveSystem(rpgSystem);
    }, [rpgSystem]);

    const handleStart = () => {
        // Always go to character creation first
        navigate('/create-character', { state: { aiRole, rpgSystem } });
    };

    return (
        <div className="min-h-screen rpg-bg text-parchment flex flex-col items-center justify-center p-8 relative">
            <motion.div
                initial={{ opacity: 0, scale: 0.97 }}
                animate={{ opacity: 1, scale: 1 }}
                className="z-10 w-full max-w-2xl panel frame-ornate p-8"
            >
                <h2 className="heading-illuminated font-serif text-4xl mb-8 text-center">
                    {t('Campaign Configuration')}
                </h2>

                {/* AI Role Selection */}
                <div className="mb-10">
                    <h3 className="font-serif text-lg text-parchment mb-4 flex items-center gap-2 uppercase tracking-widest">
                        <Bot size={18} className="text-gold-dim" /> {t('The AI Plays As')}
                    </h3>
                    <div className="grid grid-cols-2 gap-4">
                        <SelectionCard
                            selected={aiRole === 'dm'}
                            onClick={() => setAiRole('dm')}
                            title={t('Dungeon Master')}
                            desc={t('The AI controls the world, NPCs, and story.')}
                        />
                        <SelectionCard
                            selected={aiRole === 'player'}
                            onClick={() => setAiRole('player')}
                            title={t('Player / NPC')}
                            desc={t('You are the DM. The AI plays a character.')}
                        />
                    </div>
                </div>

                {/* RPG System Selection */}
                <div className="mb-10">
                    <h3 className="font-serif text-lg text-parchment mb-4 flex items-center gap-2 uppercase tracking-widest">
                        <BookOpen size={18} className="text-gold-dim" /> {t('Rule System')}
                    </h3>
                    <select
                        value={rpgSystem}
                        onChange={(e) => setRpgSystem(e.target.value)}
                        className="field-rune w-full p-4 text-lg font-body"
                    >
                        {rpgSystemOrder.map(id => (
                            <option key={id} value={id}>{rpgSystems[id].name}</option>
                        ))}
                    </select>
                    {selected && (
                        <div className="mt-4 panel p-4 flex items-center gap-4">
                            <img src={systemLogo(rpgSystem)} alt="" className="w-16 h-16 shrink-0 drop-shadow-[0_3px_10px_rgba(0,0,0,0.5)]" />
                            <div>
                                <p className="font-body text-parchment-dim italic mb-2">{t(selected.description)}</p>
                                <div className="flex flex-wrap gap-x-5 gap-y-1 font-serif text-[11px] uppercase tracking-widest text-gold-accent/80">
                                    <span>{t('Theme · ')}{t(selected.themeName)}</span>
                                    <span>{t('Dice · ')}{t(selected.dice.label)}</span>
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                <button onClick={handleStart} className="btn-rune w-full py-4 text-xl">
                    {t('Begin Adventure')}
                </button>
            </motion.div>
        </div>
    );
};

const SelectionCard: React.FC<{ selected: boolean, onClick: () => void, title: string, desc: string }> = ({ selected, onClick, title, desc }) => (
    <div
        onClick={onClick}
        className={`cursor-pointer p-4 rounded-lg border transition-all duration-200 ${selected
            ? 'bg-forest-light/20 border-gold-accent shadow-[0_0_16px_rgba(224,149,74,0.25)]'
            : 'bg-forest-base/60 border-forest-light/40 hover:border-gold-dim'
            }`}
    >
        <h4 className={`font-serif text-base mb-1 ${selected ? 'text-gold-accent' : 'text-parchment'}`}>{title}</h4>
        <p className="font-body text-sm text-parchment-dim">{desc}</p>
    </div>
);

export default SetupPage;
