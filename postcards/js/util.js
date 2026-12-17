// small shared helpers: seeded randomness, dates, storage

// The day the counter starts at (#1). Change this to pick a launch date.
export const START_DATE = '2026-12-17';

export function hashString(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
        h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
        h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
}

export function rng(seed) {
    let a = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    return function () {
        a |= 0; a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
export const randInt = (r, lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
export function shuffle(r, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ---- dates (local time, so the day flips at her midnight) ----
export function isoDate(d) {
    const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
}
export function parseIso(s) {
    const [y, m, d] = s.split('-').map(Number);
    return new Date(y, m - 1, d);
}
export function daysBetween(a, b) {
    return Math.round((parseIso(b) - parseIso(a)) / 86400000);
}
export function addDays(s, n) {
    const d = parseIso(s); d.setDate(d.getDate() + n); return isoDate(d);
}
export function todayIso() {
    const q = new URLSearchParams(location.search).get('date');
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) return q;
    return isoDate(new Date());
}
export function dayNumber(iso) {
    return daysBetween(START_DATE, iso) + 1;
}
// 0 = monday ... 6 = sunday; difficulty ramps through the week
export function weekday(iso) {
    return (parseIso(iso).getDay() + 6) % 7;
}
export function prettyDate(iso) {
    return parseIso(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

// ---- storage ----
const KEY = 'postcards.v1';
export function loadAll() {
    try { return JSON.parse(localStorage.getItem(KEY)) || { days: {} }; }
    catch { return { days: {} }; }
}
export function saveAll(state) {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
}
export function loadDay(iso) {
    return loadAll().days[iso] || {};
}
export function saveDay(iso, patch) {
    const all = loadAll();
    all.days[iso] = { ...(all.days[iso] || {}), ...patch };
    saveAll(all);
    return all.days[iso];
}
export function isDayComplete(d) {
    return !!(d && d.pack && d.pack.done && d.where && d.where.done && d.who && d.who.done);
}
export function streakFor(iso) {
    const all = loadAll();
    let n = 0, cur = iso;
    if (!isDayComplete(all.days[cur])) cur = addDays(cur, -1); // today not done yet: count up to yesterday
    while (isDayComplete(all.days[cur])) { n++; cur = addDays(cur, -1); }
    return n;
}

export function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') e.className = v;
        else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
        else if (k === 'html') e.innerHTML = v;
        else if (v !== false && v != null) e.setAttribute(k, v);
    }
    for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
    return e;
}

export function fmtTime(ms) {
    const s = Math.round(ms / 1000);
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
