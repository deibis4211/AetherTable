import React from 'react';
import { rpgSystems } from '../data/rpgSystems';
import { useT } from '../i18n';

export interface SheetCharacter {
    name?: string;
    system?: string;
    class?: string;
    race?: string;
    backstory?: string;
    notes?: string;
    stats?: Record<string, number>;
}

interface Props {
    character?: SheetCharacter | null;
    systemId?: string;
}

const abilityMod = (v: number) => Math.floor((v - 10) / 2);
const fmt = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

const CharacterSheet: React.FC<Props> = ({ character, systemId }) => {
    const t = useT();
    const sysId = character?.system || systemId || 'dnd5e';
    const system = rpgSystems[sysId] || rpgSystems['dnd5e'];
    const stats = character?.stats || {};

    if (!character) {
        return (
            <p className="font-body text-parchment-dim/70 italic text-sm p-4">
                {t("No character sheet — you hold the Dungeon Master's seat this session.")}
            </p>
        );
    }

    return (
        <div className="space-y-4">
            {/* Identity */}
            <div className="border-b border-gold-dim/30 pb-3">
                <h3 className="font-serif text-xl text-gold-accent leading-tight">{character.name || t('Unnamed')}</h3>
                <p className="font-body text-xs text-parchment-dim uppercase tracking-widest mt-1">
                    {[character.race, character.class].filter(Boolean).map(v => t(v)).join(' · ') || system.name}
                </p>
                <p className="font-serif text-[10px] text-gold-dim uppercase tracking-widest mt-0.5">{system.name}</p>
            </div>

            {/* Backstory */}
            {character.backstory && (
                <div className="border-b border-gold-dim/30 pb-3">
                    <p className="font-serif text-[10px] uppercase tracking-widest text-parchment-dim mb-1.5">{t('Backstory')}</p>
                    <p className="font-body text-xs text-parchment/90 leading-relaxed whitespace-pre-wrap">{character.backstory}</p>
                </div>
            )}

            {/* Extra Character Notes */}
            {character.notes && (
                <div className="border-b border-gold-dim/30 pb-3">
                    <p className="font-serif text-[10px] uppercase tracking-widest text-parchment-dim mb-1.5">{t('Traits, Gear & Extra Details')}</p>
                    <p className="font-body text-xs text-parchment/90 leading-relaxed whitespace-pre-wrap">{character.notes}</p>
                </div>
            )}

            {/* Attributes */}
            <div>
                <p className="font-serif text-[10px] uppercase tracking-widest text-parchment-dim mb-2">{t('Attributes')}</p>
                <div className="grid grid-cols-3 gap-2">
                    {system.stats.map(s => {
                        const v = stats[s.id] ?? s.min;
                        return (
                            <div key={s.id} className="bg-forest-base/50 border border-forest-light/40 rounded p-2 text-center" title={t(s.description)}>
                                <div className="font-serif text-[9px] uppercase tracking-wider text-parchment-dim truncate">{t(s.name)}</div>
                                <div className="font-serif text-lg text-gold-accent leading-none mt-1">{v}</div>
                                {system.usesModifier && (
                                    <div className="font-body text-[10px] text-parchment-dim">{fmt(abilityMod(v))}</div>
                                )}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Derived / Vitals */}
            {system.derived.length > 0 && (
                <div>
                    <p className="font-serif text-[10px] uppercase tracking-widest text-parchment-dim mb-2">{t('Vitals')}</p>
                    <div className="grid grid-cols-2 gap-2">
                        {system.derived.map(d => (
                            <div key={d.id} className="flex items-center justify-between bg-forest-dark/50 border border-forest-light/30 rounded px-3 py-1.5" title={t(d.description)}>
                                <span className="font-body text-xs text-parchment-dim">{t(d.name)}</span>
                                <span className="font-serif text-sm text-gold-bright">{d.compute(stats, { charClass: character.class })}</span>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Skills */}
            <div>
                <p className="font-serif text-[10px] uppercase tracking-widest text-parchment-dim mb-2">{t('Skills')}</p>
                <div className="flex flex-wrap gap-1.5">
                    {system.skills.map(sk => (
                        <span key={sk.id} className="font-body text-[11px] px-2 py-0.5 rounded bg-forest-base/60 border border-forest-light/40 text-parchment-dim">
                            {t(sk.name)}
                        </span>
                    ))}
                </div>
            </div>

            {/* Dice mechanic */}
            <div className="border-t border-gold-dim/30 pt-3">
                <p className="font-serif text-[10px] uppercase tracking-widest text-gold-accent/80 mb-1">{t('Checks · ')}{t(system.dice.label)}</p>
                <p className="font-body text-[11px] text-parchment-dim leading-relaxed italic">{t(system.dice.summary)}</p>
            </div>
        </div>
    );
};

export default CharacterSheet;
