// Active-system persistence. The chosen RPG system is remembered across the
// whole app (localStorage) and applied as `data-system` on <html>, so every
// page — landing, settings, setup, game — keeps the last-used theme.
import { rpgSystemOrder } from './data/rpgSystems';

const KEY = 'aethertable:system';

export function applyTheme(id: string): void {
    document.documentElement.setAttribute('data-system', id);
}

export function getActiveSystem(): string {
    try {
        const v = localStorage.getItem(KEY);
        if (v && rpgSystemOrder.includes(v)) return v;
    } catch { /* localStorage unavailable */ }
    return 'dnd5e';
}

export function setActiveSystem(id: string): void {
    if (!rpgSystemOrder.includes(id)) return;
    try { localStorage.setItem(KEY, id); } catch { /* localStorage unavailable */ }
    applyTheme(id);
}

export function systemLogo(id: string): string {
    return import.meta.env.BASE_URL + 'logos/' + id + '.svg';
}
