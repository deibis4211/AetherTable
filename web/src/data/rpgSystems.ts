// ── Multi-system RPG engine ───────────────────────────────────────────────
// Each system carries its own dice mechanic, character model, and derived
// stats. The UI (CharacterCreator / CharacterSheet), the dice roller, the
// per-system theme (keyed by `id` in index.css), and the DM prompt all read
// from here.

export type DiceMechanic = 'd20-mod' | 'd100-under' | 'd10-explode' | 'd20-pool';

export interface DiceSpec {
    mechanic: DiceMechanic;
    /** short label for the sheet, e.g. "d20 + modifier" */
    label: string;
    /** one-line explanation of how a check resolves */
    summary: string;
    /** injected into the DM system prompt so the AI adjudicates correctly */
    aiInstruction: string;
}

export interface StatDefinition {
    id: string;
    name: string;
    min: number;
    max: number;
    description?: string;
}

export interface SkillDefinition {
    id: string;
    name: string;
    associatedStat?: string;
}

export interface DerivedDefinition {
    id: string;
    name: string;
    description?: string;
    /** computed from base stats (+ optional character class) for a starting character */
    compute: (stats: Record<string, number>, ctx?: { charClass?: string }) => number;
}

export interface RPGSystemDefinition {
    id: string;
    name: string;
    description: string;
    /** display name of this system's visual theme */
    themeName: string;
    dice: DiceSpec;
    /** short hint on how attributes are generated in this system */
    statGen?: string;
    /** what "class" is called here: Class / Role / Occupation / Path */
    classLabel: string;
    classes?: string[];
    /** what "race" is called here; omit for human-only systems */
    raceLabel?: string;
    races?: string[];
    stats: StatDefinition[];
    /** d20 systems surface an ability modifier of floor((score-10)/2) */
    usesModifier?: boolean;
    derived: DerivedDefinition[];
    skills: SkillDefinition[];
}

// ── helpers ───────────────────────────────────────────────────────────────
const abilityMod = (v: number) => Math.floor((v - 10) / 2);

const DND_HIT_DIE: Record<string, number> = {
    Barbarian: 12,
    Fighter: 10, Paladin: 10, Ranger: 10,
    Wizard: 6, Sorcerer: 6,
};
const dndHitDie = (cls?: string) => DND_HIT_DIE[cls ?? ''] ?? 8;

const PF2_CLASS_HP: Record<string, number> = {
    Barbarian: 12,
    Fighter: 10, Champion: 10, Ranger: 10, Monk: 10,
    Wizard: 6, Sorcerer: 6,
};
const pf2ClassHp = (cls?: string) => PF2_CLASS_HP[cls ?? ''] ?? 8;

// Cyberpunk RED HP = 10 + 5×round((BODY+WILL)/2)
const cprHp = (body: number, will: number) => 10 + 5 * Math.round((body + will) / 2);

// Ordem/Enigma starting pools by class
const ENIGMA_HP: Record<string, number> = { Combatente: 12, Especialista: 8, Ocultista: 6 };
const ENIGMA_PE: Record<string, number> = { Combatente: 2, Especialista: 3, Ocultista: 4 };
const ENIGMA_SAN: Record<string, number> = { Combatente: 8, Especialista: 12, Ocultista: 16 };

// ── systems ───────────────────────────────────────────────────────────────
export const rpgSystems: Record<string, RPGSystemDefinition> = {
    'dnd5e': {
        id: 'dnd5e',
        name: 'Dungeons & Dragons 5e',
        description: "The world's greatest roleplaying game. High-fantasy heroics.",
        themeName: 'Gilded Hall',
        dice: {
            mechanic: 'd20-mod',
            label: 'd20 + modifier',
            summary: 'Roll 1d20, add the relevant ability modifier (+ proficiency if trained), meet or beat the DC.',
            aiInstruction: "Resolution: roll 1d20 + the relevant ability modifier (add +2 proficiency for trained skills), meet or beat the DC (Easy 10, Medium 15, Hard 20). A natural 20 is a critical hit, a natural 1 an auto-miss on attacks. When a player attempts something uncertain, name the ability/skill and DC and ask for the roll.",
        },
        statGen: 'Point-buy or 4d6-drop-lowest, 3–18 before racial bonuses.',
        classLabel: 'Class',
        classes: ['Fighter', 'Wizard', 'Rogue', 'Cleric', 'Paladin', 'Ranger', 'Bard', 'Druid', 'Barbarian', 'Monk', 'Sorcerer', 'Warlock'],
        raceLabel: 'Race',
        races: ['Human', 'Elf', 'Dwarf', 'Halfling', 'Half-Orc', 'Dragonborn', 'Tiefling', 'Gnome'],
        usesModifier: true,
        stats: [
            { id: 'str', name: 'Strength', min: 1, max: 20, description: 'Physical power and athleticism.' },
            { id: 'dex', name: 'Dexterity', min: 1, max: 20, description: 'Agility, reflexes, and balance.' },
            { id: 'con', name: 'Constitution', min: 1, max: 20, description: 'Health, stamina, and vital force.' },
            { id: 'int', name: 'Intelligence', min: 1, max: 20, description: 'Reason, memory, and analysis.' },
            { id: 'wis', name: 'Wisdom', min: 1, max: 20, description: 'Awareness, intuition, and insight.' },
            { id: 'cha', name: 'Charisma', min: 1, max: 20, description: 'Confidence, eloquence, and force of personality.' },
        ],
        derived: [
            { id: 'hp', name: 'Hit Points', description: 'Hit die + CON modifier.', compute: (s, c) => dndHitDie(c?.charClass) + abilityMod(s.con ?? 10) },
            { id: 'ac', name: 'Armor Class', description: '10 + DEX modifier (unarmored).', compute: s => 10 + abilityMod(s.dex ?? 10) },
            { id: 'init', name: 'Initiative', description: 'DEX modifier.', compute: s => abilityMod(s.dex ?? 10) },
            { id: 'prof', name: 'Proficiency', description: 'Bonus at level 1.', compute: () => 2 },
        ],
        skills: [
            { id: 'acrobatics', name: 'Acrobatics', associatedStat: 'dex' },
            { id: 'athletics', name: 'Athletics', associatedStat: 'str' },
            { id: 'stealth', name: 'Stealth', associatedStat: 'dex' },
            { id: 'perception', name: 'Perception', associatedStat: 'wis' },
            { id: 'persuasion', name: 'Persuasion', associatedStat: 'cha' },
            { id: 'insight', name: 'Insight', associatedStat: 'wis' },
            { id: 'arcana', name: 'Arcana', associatedStat: 'int' },
            { id: 'investigation', name: 'Investigation', associatedStat: 'int' },
        ],
    },

    'pathfinder': {
        id: 'pathfinder',
        name: 'Pathfinder 2e',
        description: 'Tactical high fantasy with deep character building and four degrees of success.',
        themeName: 'Golarion Royal',
        dice: {
            mechanic: 'd20-mod',
            label: 'd20 + modifier',
            summary: 'Roll 1d20 + ability modifier + proficiency vs the DC. Beat the DC by 10 (or nat 20) for a critical success; fail by 10 (or nat 1) for a critical failure.',
            aiInstruction: "Resolution: roll 1d20 + ability modifier + proficiency (Trained +2, Expert +4… all plus level) vs the DC. Use the FOUR degrees of success — beating the DC by 10+ or a natural 20 is a critical success; failing by 10+ or a natural 1 is a critical failure (a nat 20/1 also shifts the degree one step). Ask for the specific skill and DC.",
        },
        statGen: 'Ancestry/background/class boosts; scores typically 10–18 at level 1.',
        classLabel: 'Class',
        classes: ['Fighter', 'Wizard', 'Rogue', 'Cleric', 'Champion', 'Ranger', 'Bard', 'Druid', 'Barbarian', 'Monk', 'Sorcerer', 'Alchemist'],
        raceLabel: 'Ancestry',
        races: ['Human', 'Elf', 'Dwarf', 'Gnome', 'Goblin', 'Halfling', 'Orc', 'Leshy', 'Ratfolk'],
        usesModifier: true,
        stats: [
            { id: 'str', name: 'Strength', min: 1, max: 20, description: 'Melee power and carrying capacity.' },
            { id: 'dex', name: 'Dexterity', min: 1, max: 20, description: 'Agility, reflexes, and finesse.' },
            { id: 'con', name: 'Constitution', min: 1, max: 20, description: 'Health and stamina.' },
            { id: 'int', name: 'Intelligence', min: 1, max: 20, description: 'Reasoning and trained skills.' },
            { id: 'wis', name: 'Wisdom', min: 1, max: 20, description: 'Perception and willpower.' },
            { id: 'cha', name: 'Charisma', min: 1, max: 20, description: 'Force of personality and social grace.' },
        ],
        derived: [
            { id: 'hp', name: 'Hit Points', description: 'Ancestry (8) + class + CON modifier.', compute: (s, c) => 8 + pf2ClassHp(c?.charClass) + abilityMod(s.con ?? 10) },
            { id: 'ac', name: 'Armor Class', description: '10 + DEX modifier.', compute: s => 10 + abilityMod(s.dex ?? 10) },
            { id: 'perc', name: 'Perception', description: 'WIS modifier + trained.', compute: s => abilityMod(s.wis ?? 10) + 3 },
            { id: 'hero', name: 'Hero Points', description: 'Start each session with 1.', compute: () => 1 },
        ],
        skills: [
            { id: 'acrobatics', name: 'Acrobatics', associatedStat: 'dex' },
            { id: 'athletics', name: 'Athletics', associatedStat: 'str' },
            { id: 'stealth', name: 'Stealth', associatedStat: 'dex' },
            { id: 'perception', name: 'Perception', associatedStat: 'wis' },
            { id: 'diplomacy', name: 'Diplomacy', associatedStat: 'cha' },
            { id: 'deception', name: 'Deception', associatedStat: 'cha' },
            { id: 'occultism', name: 'Occultism', associatedStat: 'int' },
            { id: 'medicine', name: 'Medicine', associatedStat: 'wis' },
        ],
    },

    'coc': {
        id: 'coc',
        name: 'Call of Cthulhu 7e',
        description: 'Cosmic horror and investigation in the 1920s. Knowledge is peril; sanity is fragile.',
        themeName: 'Arkham Sepia',
        dice: {
            mechanic: 'd100-under',
            label: 'd100 roll-under',
            summary: 'Roll d100 under your skill/characteristic. Under ½ the value is a Hard success, under ⅕ an Extreme success; 96–100 fumbles.',
            aiInstruction: "Resolution: roll percentile dice (d100) and roll UNDER the relevant skill or characteristic value. Rolling at or under half the value is a Hard success, at or under one-fifth an Extreme success. 01 is a critical; 96–100 (or 100) is a fumble. Call for a Sanity roll (roll d100 under current SAN) whenever the investigator witnesses horror, and apply SAN loss on failure. Prefer dread and investigation over combat.",
        },
        statGen: 'Characteristics 15–90 (3d6×5 / 2d6+6 ×5). Skills are percentages.',
        classLabel: 'Occupation',
        classes: ['Antiquarian', 'Author', 'Detective', 'Dilettante', 'Doctor of Medicine', 'Journalist', 'Private Investigator', 'Professor'],
        // human-only — no race
        stats: [
            { id: 'str', name: 'Strength', min: 1, max: 99, description: 'Muscle and raw force.' },
            { id: 'con', name: 'Constitution', min: 1, max: 99, description: 'Health and resilience.' },
            { id: 'siz', name: 'Size', min: 1, max: 99, description: 'Height and mass.' },
            { id: 'dex', name: 'Dexterity', min: 1, max: 99, description: 'Speed and coordination.' },
            { id: 'app', name: 'Appearance', min: 1, max: 99, description: 'Physical attractiveness and charm.' },
            { id: 'int', name: 'Intelligence', min: 1, max: 99, description: 'Idea rolls and reasoning.' },
            { id: 'pow', name: 'Power', min: 1, max: 99, description: 'Willpower and spirit; seeds Sanity and Magic.' },
            { id: 'edu', name: 'Education', min: 1, max: 99, description: 'Formal knowledge; Know rolls.' },
            { id: 'san', name: 'Sanity', min: 0, max: 99, description: 'Current mental stability (starts equal to POW).' },
        ],
        derived: [
            { id: 'hp', name: 'Hit Points', description: '(CON + SIZ) ÷ 10.', compute: s => Math.floor(((s.con ?? 0) + (s.siz ?? 0)) / 10) },
            { id: 'mp', name: 'Magic Points', description: 'POW ÷ 5.', compute: s => Math.floor((s.pow ?? 0) / 5) },
            { id: 'sanmax', name: 'Sanity Max', description: '99 − Cthulhu Mythos.', compute: () => 99 },
            { id: 'db', name: 'Damage Bonus', description: 'From STR + SIZ (0 for 65–84).', compute: s => { const t = (s.str ?? 0) + (s.siz ?? 0); return t >= 165 ? 3 : t >= 125 ? 1 : t >= 85 ? 0 : t >= 65 ? 0 : -1; } },
        ],
        skills: [
            { id: 'spot_hidden', name: 'Spot Hidden' },
            { id: 'listen', name: 'Listen' },
            { id: 'psychology', name: 'Psychology' },
            { id: 'library_use', name: 'Library Use' },
            { id: 'occult', name: 'Occult' },
            { id: 'cthulhu_mythos', name: 'Cthulhu Mythos' },
            { id: 'firearms', name: 'Firearms (Handgun)' },
            { id: 'dodge', name: 'Dodge' },
        ],
    },

    'enigma': {
        id: 'enigma',
        name: 'Enigma of Fear',
        description: 'Paranormal investigation and survival horror. Reality frays as your NEX rises.',
        themeName: 'Occult Dossier',
        dice: {
            mechanic: 'd20-pool',
            label: 'd20 pool (keep highest)',
            summary: "Roll a number of d20 equal to your attribute, keep the HIGHEST, add the skill bonus, vs the DT. Attribute 0 ⇒ roll 2d20 keep lowest.",
            aiInstruction: "Resolution (Ordem Paranormal engine): the player rolls a POOL of d20 equal to the relevant attribute (1–5), keeps the HIGHEST die, adds the trained-skill bonus, and compares to the DT (Difficulty: Easy 10, Medium 15, Hard 20). An attribute of 0 rolls 2d20 and keeps the LOWEST. Track PV (health), PE (paranormal effort), and Sanity; exposure to the paranormal raises NEX% and costs Sanity. Lean into dread and mystery.",
        },
        statGen: 'Attributes 0–5 (starting characters 1 in each, points to raise).',
        classLabel: 'Class',
        classes: ['Combatente', 'Especialista', 'Ocultista'],
        // human investigators — no race
        stats: [
            { id: 'agi', name: 'Agility', min: 0, max: 5, description: 'Speed, reflexes, and finesse.' },
            { id: 'int', name: 'Intellect', min: 0, max: 5, description: 'Reasoning and knowledge.' },
            { id: 'vig', name: 'Vigor', min: 0, max: 5, description: 'Health and physical resilience.' },
            { id: 'pre', name: 'Presence', min: 0, max: 5, description: 'Willpower, charisma, and paranormal channel.' },
            { id: 'for', name: 'Force', min: 0, max: 5, description: 'Raw physical strength.' },
        ],
        derived: [
            { id: 'pv', name: 'PV (Health)', description: 'Class base + Vigor.', compute: (s, c) => (ENIGMA_HP[c?.charClass ?? ''] ?? 8) + (s.vig ?? 0) },
            { id: 'pe', name: 'PE (Effort)', description: 'Paranormal effort — class base + Presence.', compute: (s, c) => (ENIGMA_PE[c?.charClass ?? ''] ?? 2) + (s.pre ?? 0) },
            { id: 'san', name: 'Sanity', description: 'Class base.', compute: (_s, c) => ENIGMA_SAN[c?.charClass ?? ''] ?? 12 },
            { id: 'nex', name: 'NEX %', description: 'Paranormal exposure (your "level").', compute: () => 5 },
        ],
        skills: [
            { id: 'investigation', name: 'Investigation', associatedStat: 'int' },
            { id: 'occultism', name: 'Occultism', associatedStat: 'int' },
            { id: 'reflexes', name: 'Reflexes', associatedStat: 'agi' },
            { id: 'fortitude', name: 'Fortitude', associatedStat: 'vig' },
            { id: 'willpower', name: 'Willpower', associatedStat: 'pre' },
            { id: 'fighting', name: 'Fighting', associatedStat: 'for' },
            { id: 'perception', name: 'Perception', associatedStat: 'int' },
        ],
    },

    'cyberpunk': {
        id: 'cyberpunk',
        name: 'Cyberpunk RED',
        description: 'Dark future street-level action. Style over substance; chrome over flesh.',
        themeName: 'Night City Neon',
        dice: {
            mechanic: 'd10-explode',
            label: '1d10 + STAT + skill',
            summary: 'Roll 1d10 + STAT + skill vs the DV. A 10 explodes (roll again, add); a 1 fumbles (roll again, subtract).',
            aiInstruction: "Resolution: roll 1d10 + STAT + skill level and meet or beat the DV (Difficulty Value: Everyday 13, Difficult 15, Professional 17, Heroic 21). The d10 EXPLODES on a 10 (roll again and add) and CRITICALLY FAILS on a 1 (roll again and subtract). Track Hit Points, Humanity (lost to cyberware), and Death Saves. Keep the tone gritty, fast, and neon-noir.",
        },
        statGen: 'STATS rated 2–8 (Complementary/Edgerunner arrays).',
        classLabel: 'Role',
        classes: ['Solo', 'Netrunner', 'Tech', 'Medtech', 'Media', 'Exec', 'Lawman', 'Fixer', 'Nomad', 'Rockerboy'],
        // no fantasy races — humans + chrome
        stats: [
            { id: 'int', name: 'INT', min: 2, max: 8, description: 'Intelligence — deduction and education.' },
            { id: 'ref', name: 'REF', min: 2, max: 8, description: 'Reflexes — combat and dodging.' },
            { id: 'dex', name: 'DEX', min: 2, max: 8, description: 'Dexterity — athletics and finesse.' },
            { id: 'tech', name: 'TECH', min: 2, max: 8, description: 'Technique — fixing and crafting.' },
            { id: 'cool', name: 'COOL', min: 2, max: 8, description: 'Nerve, presence, and resolve.' },
            { id: 'will', name: 'WILL', min: 2, max: 8, description: 'Willpower and composure.' },
            { id: 'luck', name: 'LUCK', min: 2, max: 8, description: 'Luck points spent to boost rolls.' },
            { id: 'move', name: 'MOVE', min: 2, max: 8, description: 'Movement allowance.' },
            { id: 'body', name: 'BODY', min: 2, max: 8, description: 'Strength, stamina, and hit points.' },
            { id: 'emp', name: 'EMP', min: 2, max: 8, description: 'Empathy — seeds Humanity.' },
        ],
        derived: [
            { id: 'hp', name: 'Hit Points', description: '10 + 5 × round((BODY+WILL)/2).', compute: s => cprHp(s.body ?? 2, s.will ?? 2) },
            { id: 'hum', name: 'Humanity', description: 'EMP × 10 (erodes with cyberware).', compute: s => (s.emp ?? 2) * 10 },
            { id: 'sw', name: 'Seriously Wounded', description: 'Half of max HP.', compute: s => Math.ceil(cprHp(s.body ?? 2, s.will ?? 2) / 2) },
            { id: 'death', name: 'Death Save', description: 'Roll under BODY to survive.', compute: s => s.body ?? 2 },
        ],
        skills: [
            { id: 'handgun', name: 'Handgun', associatedStat: 'ref' },
            { id: 'perception', name: 'Perception', associatedStat: 'int' },
            { id: 'stealth', name: 'Stealth', associatedStat: 'dex' },
            { id: 'brawling', name: 'Brawling', associatedStat: 'dex' },
            { id: 'persuasion', name: 'Persuasion', associatedStat: 'cool' },
            { id: 'interface', name: 'Interface (Netrun)', associatedStat: 'ref' },
            { id: 'tech_skill', name: 'Tech', associatedStat: 'tech' },
            { id: 'athletics', name: 'Athletics', associatedStat: 'dex' },
        ],
    },
};

/** Ordered list for the Setup dropdown. */
export const rpgSystemOrder = ['dnd5e', 'pathfinder', 'coc', 'enigma', 'cyberpunk'];
