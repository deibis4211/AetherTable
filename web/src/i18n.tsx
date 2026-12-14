import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';

// Lightweight i18n, mirroring the main portfolio: auto-detect the device
// language, toggle EN <-> PT-BR on Alt+B (or the [EN]/[PT] button), persist the
// choice. gettext-style: the English source string is the key; missing PT keys
// fall back to English, so nothing ever breaks. Keys must match the exact text
// passed to t() in the components (byte-for-byte, incl. trailing spaces).

type Lang = 'en' | 'pt';
const KEY = 'aethertable:lang';

const PT: Record<string, string> = {
    // ── Landing ──
    'The Unwritten Realm': 'O Reino Não Escrito',
    'Where an unsleeping intelligence weaves your legend, turn by turn.': 'Onde uma inteligência que nunca dorme tece a sua lenda, turno a turno.',
    'Enter the Realm': 'Entrar no Reino',
    'Dynamic Combat': 'Combate Dinâmico',
    'Visceral descriptions and tactical depth, narrated in the moment.': 'Descrições viscerais e profundidade tática, narradas no momento.',
    'Infinite Stories': 'Histórias Infinitas',
    'No two adventures alike. The world remembers and evolves with you.': 'Nenhuma aventura é igual. O mundo lembra e evolui com você.',
    'Lethal Stakes': 'Riscos Letais',
    'True peril awaits. Your choices — and your dice — decide your fate.': 'O perigo é real. Suas escolhas — e seus dados — decidem seu destino.',
    'Narrated by ': 'Narrado por ',
    'Settings': 'Ajustes',
    'API key required': 'Falta a chave',
    'Choose Your Engine': 'Escolha Seu Motor',
    'This build carries no API key. Bring your own — or point it at a model running on your own machine, free.': 'Esta build não traz nenhuma chave de API. Use a sua — ou aponte para um modelo rodando na sua própria máquina, de graça.',
    // ── Settings (bring your own key) ──
    'Engine Settings': 'Ajustes do Motor',
    'Choose where your story is generated. Local models are free and never leave your machine; cloud models need a key of your own.': 'Escolha onde sua história é gerada. Modelos locais são gratuitos e nunca saem da sua máquina; modelos na nuvem exigem uma chave sua.',
    'Backend': 'Motor',
    'Ollama — local, free': 'Ollama — local, gratuito',
    'LM Studio — local, free': 'LM Studio — local, gratuito',
    'Google Gemini — cloud': 'Google Gemini — nuvem',
    'OpenAI — cloud or any compatible endpoint': 'OpenAI — nuvem ou qualquer endpoint compatível',
    'Needs your API key.': 'Precisa da sua chave de API.',
    'No key needed — runs on your machine.': 'Sem chave — roda na sua máquina.',
    'API Key': 'Chave de API',
    'Paste your key…': 'Cole sua chave…',
    'Show key': 'Mostrar chave',
    'Hide key': 'Ocultar chave',
    'Get a key': 'Obter uma chave',
    'Model': 'Modelo',
    'Endpoint': 'Endpoint',
    'Save': 'Salvar',
    'Saved': 'Salvo',
    'Save & Begin': 'Salvar e Começar',
    'Runs on your machine. Start it with `ollama serve`, then `ollama pull IPedrax/firefly-v5`. Any other Ollama model works — just change the name.': 'Roda na sua máquina. Inicie com `ollama serve` e rode `ollama pull IPedrax/firefly-v5`. Qualquer outro modelo do Ollama funciona — é só trocar o nome.',
    'Runs on your machine. Load a model in LM Studio and start its local server.': 'Roda na sua máquina. Carregue um modelo no LM Studio e inicie o servidor local dele.',
    'Your key is stored only in this browser. Gemini is also the only backend that can hear you speak.': 'Sua chave fica apenas neste navegador. O Gemini também é o único motor capaz de ouvir sua voz.',
    'Works with OpenAI or any server that speaks the same API — change the endpoint below to use a proxy.': 'Funciona com a OpenAI ou qualquer servidor que fale a mesma API — troque o endpoint abaixo para usar um proxy.',
    'Your key is kept in this browser only and forwarded to the model you chose. AetherTable stores no keys, and this build ships with none.': 'Sua chave fica somente neste navegador e é encaminhada ao modelo que você escolheu. O AetherTable não guarda chave alguma, e esta build não vem com nenhuma.',
    // ── Setup ──
    'Campaign Configuration': 'Configuração da Campanha',
    'The AI Plays As': 'A IA Joga Como',
    'Dungeon Master': 'Mestre',
    'The AI controls the world, NPCs, and story.': 'A IA controla o mundo, os NPCs e a história.',
    'Player / NPC': 'Jogador / NPC',
    'You are the DM. The AI plays a character.': 'Você é o Mestre. A IA interpreta um personagem.',
    'Rule System': 'Sistema de Regras',
    'Begin Adventure': 'Começar Aventura',
    'Theme · ': 'Tema · ',
    'Dice · ': 'Dados · ',
    // ── Character Creator ──
    'Review AI Character': 'Revisar Personagem da IA',
    'Create Your Hero': 'Crie Seu Herói',
    'The AI has proposed a character. Edit and Approve.': 'A IA propôs um personagem. Edite e aprove.',
    'Back': 'Voltar',
    'Name': 'Nome',
    'Race': 'Raça',
    'Ancestry': 'Ancestralidade',
    'Class': 'Classe',
    'Role': 'Papel',
    'Occupation': 'Ocupação',
    'Enter Name...': 'Digite o nome...',
    'Conjuring...': 'Conjurando...',
    'Regenerate': 'Regenerar',
    'Auto-Generate (AI)': 'Gerar com IA',
    'Approve & Start': 'Aprovar e Começar',
    'Save & Embark': 'Salvar e Partir',
    'Attributes': 'Atributos',
    'Derived': 'Derivados',
    // ── Game ──
    'Attuned': 'Sintonizado',
    'Attuning…': 'Sintonizando…',
    'Severed': 'Rompido',
    'Reconnect': 'Reconectar',
    'Sheet': 'Ficha',
    'DM': 'Mestre',
    'Ally': 'Aliado',
    'You': 'Você',
    'The Dungeon Master': 'O Mestre',
    'Declare your action…': 'Declare sua ação…',
    'Send': 'Enviar',
    'Hold to Speak': 'Segure para Falar',
    'Hold to speak': 'Segure para falar',
    'Listening…': 'Ouvindo…',
    'Listening': 'Ouvindo',
    'Mute': 'Silenciar',
    'Unmute': 'Ativar som',
    'Mute the Voice': 'Silenciar a Voz',
    'Unmute the Voice': 'Ativar a Voz',
    'Character Sheet': 'Ficha de Personagem',
    'Close sheet': 'Fechar ficha',
    'Connection lost. Is the engine running on the other end?': 'Conexão perdida. O motor está rodando do outro lado?',
    'The aether refuses': 'O éter recusa',
    'The engine could not be reached.': 'Não foi possível alcançar o motor.',
    'Chronicle': 'Crônica',
    'Story Chronicle & Recap': 'Crônica e Resumo da História',
    'Generated outside the DM chat — never alters or interrupts your live session.': 'Gerado fora do chat com o Mestre — nunca altera nem interrompe sua sessão.',
    'Close chronicle': 'Fechar crônica',
    'Quick Recap': 'Resumo Rápido',
    'Structured summary of key events, allies, gear & open threads.': 'Resumo estruturado dos eventos, aliados, itens e tramas em aberto.',
    'Full Story (Book)': 'História Completa (Livro)',
    'Complete literary retelling divided into titled chapters.': 'Narrativa literária completa dividida em capítulos com título.',
    'Writing chapters…': 'Escrevendo capítulos…',
    'Summarizing story…': 'Resumindo história…',
    'Write Book Chronicle': 'Escrever Livro por Capítulos',
    'Generate Quick Recap': 'Gerar Resumo Rápido',
    'Copy': 'Copiar',
    'Copied': 'Copiado',
    'Download .md': 'Baixar .md',
    'Import .md': 'Importar .md',
    'Save .md to Server': 'Salvar .md no Servidor',
    'Lore & Rules Presets (.md)': 'Predefinições de Lore e Regras (.md)',
    'Load Preset': 'Carregar',
    'Loaded': 'Carregado',
    'Saved to server': 'Salvo no servidor',
    'Downloaded': 'Baixado',
    'Save current character, lore & DM rules into saves/ on the server': 'Salvar personagem, lore e regras do Mestre em saves/ no servidor',
    'Play at least one turn before generating a story recap.': 'Jogue pelo menos um turno antes de gerar um resumo da história.',
    'Campaigns in saves/': 'Campanhas em saves/',
    'Select all': 'Selecionar todas',
    'Clear': 'Limpar',
    'Refresh saves': 'Atualizar saves',
    'Current': 'Atual',
    'msgs': 'msgs',
    'Using current in-browser session (no JSON files in saves/ yet).': 'Usando a sessão atual do navegador (ainda sem arquivos JSON em saves/).',
    'Tick at least one campaign save above to generate a recap or book.': 'Marque pelo menos uma campanha acima para gerar o resumo ou livro.',
    'Turn your selected campaign save(s) into a chapter-by-chapter book you can read, copy, or download.': 'Transforme as campanhas selecionadas em um livro por capítulos para ler, copiar ou baixar.',
    'Generate a fast structured recap of your selected campaign save(s) — great for catching up or starting a new Act.': 'Gere um resumo rápido e estruturado das campanhas selecionadas — ótimo para relembrar ou começar um novo Ato.',
    '"Speak or write, adventurer. The Dungeon Master leans close, quill poised, awaiting the first turn of your tale…"': '"Fale ou escreva, aventureiro. O Mestre se inclina, pena em riste, aguardando o primeiro turno da sua história…"',
    // ── Sheet ──
    'Vitals': 'Vitais',
    'Skills': 'Perícias',
    'Checks · ': 'Testes · ',
    'Unnamed': 'Sem nome',
    "No character sheet — you hold the Dungeon Master's seat this session.": 'Sem ficha — você ocupa o assento de Mestre nesta sessão.',
    // ── RPG system data (rpgSystems.ts) ──
    "The world's greatest roleplaying game. High-fantasy heroics.": 'O maior RPG do mundo. Heroísmo de alta fantasia.',
    'Tactical high fantasy with deep character building and four degrees of success.': 'Alta fantasia tática, com criação de personagem profunda e quatro graus de sucesso.',
    'Cosmic horror and investigation in the 1920s. Knowledge is peril; sanity is fragile.': 'Horror cósmico e investigação nos anos 1920. O conhecimento é perigo; a sanidade é frágil.',
    'Paranormal investigation and survival horror. Reality frays as your NEX rises.': 'Investigação paranormal e horror de sobrevivência. A realidade se desfaz conforme seu NEX aumenta.',
    'Dark future street-level action. Style over substance; chrome over flesh.': 'Ação de rua num futuro sombrio. Estilo acima de substância; cromo acima da carne.',
    'Gilded Hall': 'Salão Dourado',
    'Golarion Royal': 'Realeza de Golarion',
    'Arkham Sepia': 'Sépia de Arkham',
    'Occult Dossier': 'Dossiê Oculto',
    'Night City Neon': 'Neon de Night City',
    'd20 + modifier': 'd20 + modificador',
    'd100 roll-under': 'd100 rolar-abaixo',
    'd20 pool (keep highest)': 'conjunto de d20 (mantém o maior)',
    '1d10 + STAT + skill': '1d10 + ATRIB + perícia',
    'Roll 1d20, add the relevant ability modifier (+ proficiency if trained), meet or beat the DC.': 'Role 1d20, some o modificador de habilidade relevante (+ proficiência se treinado) e alcance ou supere a CD.',
    'Roll 1d20 + ability modifier + proficiency vs the DC. Beat the DC by 10 (or nat 20) for a critical success; fail by 10 (or nat 1) for a critical failure.': 'Role 1d20 + modificador de habilidade + proficiência contra a CD. Supere a CD por 10 (ou 20 natural) para um sucesso crítico; falhe por 10 (ou 1 natural) para uma falha crítica.',
    'Roll d100 under your skill/characteristic. Under ½ the value is a Hard success, under ⅕ an Extreme success; 96–100 fumbles.': 'Role d100 abaixo da sua perícia/característica. Abaixo de ½ do valor é um sucesso Difícil; abaixo de ⅕, um Extremo; 96–100 é desastre.',
    'Roll a number of d20 equal to your attribute, keep the HIGHEST, add the skill bonus, vs the DT. Attribute 0 ⇒ roll 2d20 keep lowest.': 'Role uma quantidade de d20 igual ao seu atributo, mantenha o MAIOR, some o bônus de perícia, contra o DT. Atributo 0 ⇒ role 2d20 e mantenha o menor.',
    'Roll 1d10 + STAT + skill vs the DV. A 10 explodes (roll again, add); a 1 fumbles (roll again, subtract).': 'Role 1d10 + ATRIB + perícia contra o DV. Um 10 explode (role de novo e some); um 1 falha (role de novo e subtraia).',
    'Point-buy or 4d6-drop-lowest, 3–18 before racial bonuses.': 'Compra por pontos ou 4d6 descartando o menor, 3–18 antes de bônus raciais.',
    'Ancestry/background/class boosts; scores typically 10–18 at level 1.': 'Aumentos de ancestralidade/antecedente/classe; valores geralmente 10–18 no nível 1.',
    'Characteristics 15–90 (3d6×5 / 2d6+6 ×5). Skills are percentages.': 'Características 15–90 (3d6×5 / 2d6+6 ×5). Perícias são porcentagens.',
    'Attributes 0–5 (starting characters 1 in each, points to raise).': 'Atributos 0–5 (personagens iniciais com 1 em cada, pontos para aumentar).',
    'STATS rated 2–8 (Complementary/Edgerunner arrays).': 'STATS de 2–8 (distribuições Complementary/Edgerunner).',
    'Strength': 'Força', 'Dexterity': 'Destreza', 'Constitution': 'Constituição', 'Intelligence': 'Inteligência', 'Wisdom': 'Sabedoria', 'Charisma': 'Carisma',
    'Size': 'Tamanho', 'Appearance': 'Aparência', 'Power': 'Poder', 'Education': 'Educação', 'Sanity': 'Sanidade',
    'Agility': 'Agilidade', 'Intellect': 'Intelecto', 'Vigor': 'Vigor', 'Presence': 'Presença', 'Force': 'Força',
    'Acrobatics': 'Acrobacia', 'Athletics': 'Atletismo', 'Stealth': 'Furtividade', 'Perception': 'Percepção', 'Persuasion': 'Persuasão', 'Insight': 'Intuição', 'Arcana': 'Arcanismo', 'Investigation': 'Investigação',
    'Diplomacy': 'Diplomacia', 'Deception': 'Enganação', 'Occultism': 'Ocultismo', 'Medicine': 'Medicina',
    'Spot Hidden': 'Localizar', 'Listen': 'Escutar', 'Psychology': 'Psicologia', 'Library Use': 'Usar Biblioteca', 'Occult': 'Ocultismo', 'Cthulhu Mythos': 'Mythos de Cthulhu', 'Firearms (Handgun)': 'Armas de Fogo (Pistola)', 'Dodge': 'Esquiva',
    'Reflexes': 'Reflexos', 'Fortitude': 'Fortitude', 'Willpower': 'Força de Vontade', 'Fighting': 'Luta',
    'Handgun': 'Pistola', 'Brawling': 'Briga', 'Tech': 'Tecnologia',
    'Hit Points': 'Pontos de Vida', 'Armor Class': 'Classe de Armadura', 'Initiative': 'Iniciativa', 'Proficiency': 'Proficiência', 'Hero Points': 'Pontos de Herói', 'Magic Points': 'Pontos de Magia', 'Sanity Max': 'Sanidade Máx.', 'Damage Bonus': 'Bônus de Dano', 'PV (Health)': 'PV (Vida)', 'PE (Effort)': 'PE (Esforço)', 'NEX %': 'NEX %', 'Humanity': 'Humanidade', 'Seriously Wounded': 'Gravemente Ferido', 'Death Save': 'Teste de Morte',
    // ── Classes, ancestries & occupations ──
    'Fighter': 'Guerreiro', 'Wizard': 'Mago', 'Rogue': 'Ladino', 'Cleric': 'Clérigo', 'Paladin': 'Paladino', 'Ranger': 'Patrulheiro', 'Bard': 'Bardo', 'Druid': 'Druida', 'Barbarian': 'Bárbaro', 'Monk': 'Monge', 'Sorcerer': 'Feiticeiro', 'Warlock': 'Bruxo', 'Champion': 'Campeão', 'Alchemist': 'Alquimista',
    'Antiquarian': 'Antiquário', 'Author': 'Escritor', 'Detective': 'Detetive', 'Dilettante': 'Diletante', 'Doctor of Medicine': 'Médico', 'Journalist': 'Jornalista', 'Private Investigator': 'Investigador Particular', 'Professor': 'Professor',
    'Combatente': 'Combatente', 'Especialista': 'Especialista', 'Ocultista': 'Ocultista',
    'Solo': 'Solo', 'Netrunner': 'Netrunner', 'Medtech': 'Medtech', 'Media': 'Media', 'Exec': 'Exec', 'Lawman': 'Lawman', 'Fixer': 'Fixer', 'Nomad': 'Nomad', 'Rockerboy': 'Rockerboy',
    'Human': 'Humano', 'Elf': 'Elfo', 'Dwarf': 'Anão', 'Halfling': 'Halfling', 'Half-Orc': 'Meio-Orc', 'Dragonborn': 'Draconato', 'Tiefling': 'Tiefling', 'Gnome': 'Gnomo', 'Goblin': 'Goblin', 'Orc': 'Orc', 'Leshy': 'Leshy', 'Ratfolk': 'Ratfolk',
    // ── Attribute & derived-stat descriptions ──
    'Physical power and athleticism.': 'Poder físico e atletismo.',
    'Agility, reflexes, and balance.': 'Agilidade, reflexos e equilíbrio.',
    'Health, stamina, and vital force.': 'Saúde, vigor e força vital.',
    'Reason, memory, and analysis.': 'Razão, memória e análise.',
    'Awareness, intuition, and insight.': 'Percepção, intuição e discernimento.',
    'Confidence, eloquence, and force of personality.': 'Confiança, eloquência e força de personalidade.',
    'Melee power and carrying capacity.': 'Poder corpo a corpo e capacidade de carga.',
    'Agility, reflexes, and finesse.': 'Agilidade, reflexos e precisão.',
    'Health and stamina.': 'Saúde e vigor.',
    'Reasoning and trained skills.': 'Raciocínio e perícias treinadas.',
    'Perception and willpower.': 'Percepção e força de vontade.',
    'Force of personality and social grace.': 'Força de personalidade e desenvoltura social.',
    'Muscle and raw force.': 'Músculos e força bruta.',
    'Health and resilience.': 'Saúde e resistência.',
    'Height and mass.': 'Altura e massa.',
    'Speed and coordination.': 'Velocidade e coordenação.',
    'Physical attractiveness and charm.': 'Atratividade física e charme.',
    'Idea rolls and reasoning.': 'Testes de Ideia e raciocínio.',
    'Willpower and spirit; seeds Sanity and Magic.': 'Força de vontade e espírito; origem da Sanidade e da Magia.',
    'Formal knowledge; Know rolls.': 'Conhecimento formal; testes de Saber.',
    'Current mental stability (starts equal to POW).': 'Estabilidade mental atual (começa igual a POW).',
    'Speed, reflexes, and finesse.': 'Velocidade, reflexos e precisão.',
    'Reasoning and knowledge.': 'Raciocínio e conhecimento.',
    'Health and physical resilience.': 'Saúde e resistência física.',
    'Willpower, charisma, and paranormal channel.': 'Força de vontade, carisma e canalização paranormal.',
    'Raw physical strength.': 'Força física bruta.',
    'Intelligence — deduction and education.': 'Inteligência — dedução e educação.',
    'Reflexes — combat and dodging.': 'Reflexos — combate e esquiva.',
    'Dexterity — athletics and finesse.': 'Destreza — atletismo e precisão.',
    'Technique — fixing and crafting.': 'Técnica — consertos e fabricação.',
    'Nerve, presence, and resolve.': 'Sangue-frio, presença e determinação.',
    'Willpower and composure.': 'Força de vontade e compostura.',
    'Luck points spent to boost rolls.': 'Pontos de Sorte gastos para melhorar rolagens.',
    'Movement allowance.': 'Capacidade de movimento.',
    'Strength, stamina, and hit points.': 'Força, vigor e pontos de vida.',
    'Empathy — seeds Humanity.': 'Empatia — origem da Humanidade.',
    'Hit die + CON modifier.': 'Dado de vida + modificador de CON.',
    '10 + DEX modifier (unarmored).': '10 + modificador de DEX (sem armadura).',
    'DEX modifier.': 'Modificador de DEX.',
    'Bonus at level 1.': 'Bônus no nível 1.',
    'Ancestry (8) + class + CON modifier.': 'Ancestralidade (8) + classe + modificador de CON.',
    '10 + DEX modifier.': '10 + modificador de DEX.',
    'WIS modifier + trained.': 'Modificador de WIS + treinado.',
    'Start each session with 1.': 'Comece cada sessão com 1.',
    '99 − Cthulhu Mythos.': '99 − Mitos de Cthulhu.',
    'From STR + SIZ (0 for 65–84).': 'De STR + SIZ (0 para 65–84).',
    'Class base + Vigor.': 'Base da classe + Vigor.',
    'Paranormal effort — class base + Presence.': 'Esforço paranormal — base da classe + Presença.',
    'Class base.': 'Base da classe.',
    'Paranormal exposure (your "level").': 'Exposição paranormal (seu "nível").',
    '10 + 5 × round((BODY+WILL)/2).': '10 + 5 × arredondar((BODY+WILL)/2).',
    'EMP × 10 (erodes with cyberware).': 'EMP × 10 (corrói com cyberware).',
    'Half of max HP.': 'Metade do HP máximo.',
    'Roll under BODY to survive.': 'Role abaixo de BODY para sobreviver.',
};

interface Ctx { lang: Lang; t: (s?: string) => string; toggle: () => void; }
const LangContext = createContext<Ctx>({ lang: 'en', t: (s) => s ?? '', toggle: () => { } });

function detect(): Lang {
    try {
        const saved = localStorage.getItem(KEY);
        if (saved === 'en' || saved === 'pt') return saved;
    } catch { /* localStorage unavailable */ }
    return (navigator.language || '').toLowerCase().startsWith('pt') ? 'pt' : 'en';
}

export const LangProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [lang, setLang] = useState<Lang>(detect);

    const toggle = useCallback(() => {
        setLang(prev => {
            const next: Lang = prev === 'en' ? 'pt' : 'en';
            try { localStorage.setItem(KEY, next); } catch { /* ignore */ }
            return next;
        });
    }, []);

    useEffect(() => {
        document.documentElement.lang = lang === 'pt' ? 'pt-BR' : 'en';
    }, [lang]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.altKey && e.code === 'KeyB') { e.preventDefault(); toggle(); }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [toggle]);

    const t = useCallback((s?: string) => (!s ? '' : lang === 'pt' ? (PT[s] ?? s) : s), [lang]);

    return <LangContext.Provider value={{ lang, t, toggle }}>{children}</LangContext.Provider>;
};

export const useLang = () => useContext(LangContext);
export const useT = () => useContext(LangContext).t;

export const LangToggle: React.FC = () => {
    const { lang, toggle } = useLang();
    return (
        <button
            onClick={toggle}
            className="fixed bottom-4 left-4 z-50 font-serif text-[11px] uppercase tracking-widest px-2.5 py-1 rounded border border-gold-dim/60 text-gold-accent bg-forest-dark/80 backdrop-blur-sm hover:border-gold-accent hover:text-gold-bright transition-colors shadow-lg"
            aria-label="Switch language — Alt+B"
            title="Alt+B"
        >
            {lang === 'pt' ? '[PT]' : '[EN]'}
        </button>
    );
};
