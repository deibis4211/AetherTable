// Where the engine lives. In dev we talk straight to the local FastAPI on :8000;
// a built bundle assumes the same origin (the shipped nginx.conf proxies /api and
// /ws through to the backend). Point VITE_API_BASE anywhere else if you host it
// differently — e.g. VITE_API_BASE=http://192.168.1.20:8000 for a box on your LAN.
const DEV = import.meta.env.DEV;

export const API_BASE: string =
    (import.meta.env.VITE_API_BASE as string) ?? (DEV ? 'http://127.0.0.1:8000' : '');

export function wsUrl(path: string): string {
    // '' means same-origin, so derive ws:// or wss:// from however the page loaded.
    return (API_BASE || location.origin).replace(/^http/, 'ws') + path;
}
