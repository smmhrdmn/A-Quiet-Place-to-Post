// stage 2: where is this postcard from? hints unlock with each wrong guess.
import { PLACES } from './places.js';
import { LAND } from './landgrid.js';
import { rng, shuffle, daysBetween, el } from './util.js';

export const MAX_GUESSES = 6;

// a fixed shuffle so every place shows up once before any repeats
const ORDER = shuffle(rng('postcards-order-v1'), PLACES.map((_, i) => i));
export function placeFor(iso) {
    const n = daysBetween('2024-01-01', iso);
    return PLACES[ORDER[((n % ORDER.length) + ORDER.length) % ORDER.length]];
}

const norm = s => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z]/g, '');
const NAMES = PLACES.flatMap(p => [{ label: p.n, sub: p.c, place: p }, ...(p.alt || []).map(a => ({ label: a, sub: `${p.n}, ${p.c}`, place: p }))]);
export function findPlace(text) {
    const t = norm(text);
    return NAMES.find(x => norm(x.label) === t)?.place || null;
}

export function distanceKm(a, b) {
    const R = 6371, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}
export function bearing(a, b) {
    const rad = Math.PI / 180;
    const y = Math.sin((b.lon - a.lon) * rad) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lon - a.lon) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
}
const ARROWS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
export const arrowFor = deg => ARROWS[Math.round(deg / 45) % 8];

export function hintsFor(place, iso) {
    // the map circle is nudged off-centre so it's a nudge, not an answer
    const r = rng(`where:${iso}`);
    const ang = r() * Math.PI * 2, off = 3 + r() * 5; // degrees
    return [
        { label: 'postmarked', text: `somewhere in ${place.cont}` },
        { label: 'overheard', text: `“${place.hi}”` },
        { label: 'for breakfast', text: place.food },
        { label: 'on the map', map: { lat: place.lat + Math.sin(ang) * off, lon: place.lon + Math.cos(ang) * off * 1.3, radius: 16 } },
        { label: 'a little clue', text: place.clue },
        { label: 'the stamp says', text: place.c },
    ];
}

export function starsForWhere(guessCount, solved) {
    if (!solved) return 0;
    return guessCount <= 2 ? 3 : guessCount <= 4 ? 2 : 1;
}

// ---- dot map ----
let landBits = null;
function land() {
    if (landBits) return landBits;
    landBits = [];
    for (const ch of LAND.hex) { const v = parseInt(ch, 16); for (let b = 3; b >= 0; b--) landBits.push((v >> b) & 1); }
    return landBits;
}
export function drawMap(canvas, { circle, pins = [], reveal, width, dpr: forcedDpr } = {}) {
    const dpr = forcedDpr || window.devicePixelRatio || 1;
    const w = width || canvas.clientWidth || 320, h = Math.round(w * LAND.rows / LAND.cols);
    canvas.style.height = h + 'px';
    canvas.width = w * dpr; canvas.height = h * dpr;
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    const cw = w / LAND.cols, ch = h / LAND.rows;
    const bits = land();
    const toXY = (lat, lon) => [((lon + 180) / 360) * w, ((LAND.lat0 - lat) / (LAND.rows * LAND.step)) * h];
    for (let r = 0; r < LAND.rows; r++) for (let c = 0; c < LAND.cols; c++) {
        const on = bits[r * LAND.cols + c];
        ctx.fillStyle = on ? 'rgba(42,24,24,0.42)' : 'rgba(255,245,250,0.55)';
        const rad = on ? Math.min(cw, ch) * 0.34 : Math.min(cw, ch) * 0.14;
        ctx.beginPath(); ctx.arc(c * cw + cw / 2, r * ch + ch / 2, rad, 0, Math.PI * 2); ctx.fill();
    }
    if (circle) {
        const [x, y] = toXY(circle.lat, circle.lon);
        const rad = (circle.radius / 360) * w;
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, 'rgba(255,105,180,0.35)'); g.addColorStop(1, 'rgba(255,105,180,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
        ctx.setLineDash([3, 4]); ctx.strokeStyle = 'rgba(255,105,180,0.8)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    }
    for (const p of pins) {
        const [x, y] = toXY(p.lat, p.lon);
        ctx.fillStyle = 'rgba(42,24,24,0.75)';
        ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    if (reveal) {
        const [x, y] = toXY(reveal.lat, reveal.lon);
        ctx.fillStyle = '#ff69b4';
        ctx.beginPath(); ctx.arc(x, y, Math.max(5, w / 70), 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, w / 300); ctx.stroke();
    }
}

// ---------------- UI ----------------
export function mountWhere(root, iso, saved, onSave, onDone) {
    const place = placeFor(iso);
    const hints = hintsFor(place, iso);
    const guesses = saved.guesses || []; // names
    let finished = !!saved.done;

    const hintList = el('ol', { class: 'hints' });
    const canvas = el('canvas', { class: 'dotmap' });
    const guessList = el('ul', { class: 'guesses' });
    const input = el('input', { class: 'guess-input', type: 'text', placeholder: 'type a place…', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false' });
    const sugg = el('ul', { class: 'suggestions' });
    const btn = el('button', { class: 'btn', type: 'submit' }, 'guess');
    const msg = el('p', { class: 'stage-msg' });
    const form = el('form', { class: 'guess-form' }, el('div', { class: 'guess-field' }, input, sugg), btn);

    root.append(
        el('p', { class: 'stage-intro' }, 'a postcard arrived, but the address is smudged. where is it from?'),
        el('div', { class: 'postcard-front' }, canvas, hintList),
        guessList, form, msg
    );

    function solved() { return guesses.some(g => findPlace(g) === place); }

    let shownBefore = -1;
    function render() {
        const wrong = guesses.filter(g => findPlace(g) !== place).length;
        const shown = finished ? hints.length : Math.min(hints.length, 1 + wrong);
        hintList.innerHTML = '';
        let mapHint = null;
        hints.forEach((h, i) => {
            if (h.map && i < shown) mapHint = h.map;
            const fresh = shownBefore >= 0 && i >= shownBefore && i < shown;
            const li = el('li', { class: (i < shown ? 'hint shown' : 'hint locked') + (fresh ? ' fresh' : '') },
                el('span', { class: 'hint-label' }, h.label),
                el('span', { class: 'hint-text' }, i < shown ? (h.map ? 'see the circle ↑' : h.text) : '· · ·'));
            hintList.append(li);
        });
        shownBefore = shown;
        const pins = guesses.map(findPlace).filter(Boolean);
        drawMap(canvas, { circle: mapHint, pins, reveal: finished ? place : null });

        guessList.innerHTML = '';
        for (const g of guesses) {
            const p = findPlace(g);
            const right = p === place;
            const d = right ? 0 : distanceKm(p, place);
            guessList.append(el('li', { class: right ? 'guess right' : 'guess' },
                el('span', { class: 'guess-name' }, p.n),
                el('span', { class: 'guess-dist' }, right ? '❀ that\'s it' : `${Math.round(d).toLocaleString()} km ${arrowFor(bearing(p, place))}`)));
        }
        const left = MAX_GUESSES - guesses.length;
        if (finished) {
            form.style.display = 'none';
            msg.innerHTML = solved()
                ? `<em>${place.n}</em>, ${place.c}. found in ${guesses.length}.`
                : `it was <em>${place.n}</em>, ${place.c}. next time ♡`;
        } else {
            msg.textContent = `${left} guess${left === 1 ? '' : 'es'} left`;
        }
    }

    let active = -1, matches = [];
    function showSugg() {
        const q = norm(input.value);
        sugg.innerHTML = '';
        active = -1;
        if (!q) { matches = []; return; }
        const used = new Set(guesses.map(g => findPlace(g)));
        matches = NAMES.filter(x => norm(x.label).includes(q) && !used.has(x.place))
            .sort((a, b) => norm(a.label).indexOf(q) - norm(b.label).indexOf(q))
            .slice(0, 6);
        matches.forEach((m, i) => {
            sugg.append(el('li', { onpointerdown: e => { e.preventDefault(); input.value = m.label; sugg.innerHTML = ''; submit(); } },
                m.label, el('span', { class: 'sugg-sub' }, m.sub)));
        });
    }
    input.addEventListener('input', showSugg);
    input.addEventListener('keydown', e => {
        const items = [...sugg.children];
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!items.length) return;
            active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
            items.forEach((li, i) => li.classList.toggle('active', i === active));
        } else if (e.key === 'Enter' && active >= 0 && matches[active]) {
            input.value = matches[active].label;
        }
    });
    input.addEventListener('blur', () => setTimeout(() => (sugg.innerHTML = ''), 120));
    form.addEventListener('submit', e => { e.preventDefault(); submit(); });

    function submit() {
        if (finished) return;
        let p = findPlace(input.value);
        if (!p && matches.length === 1) p = matches[0].place;
        if (!p) { msg.textContent = 'not on the map yet. pick one from the list'; form.classList.add('shake'); setTimeout(() => form.classList.remove('shake'), 400); return; }
        if (guesses.some(g => findPlace(g) === p)) { msg.textContent = 'already guessed that one'; return; }
        guesses.push(p.n);
        input.value = ''; sugg.innerHTML = '';
        const right = p === place;
        if (right || guesses.length >= MAX_GUESSES) finished = true;
        const stars = starsForWhere(guesses.length, right);
        onSave({ guesses, done: finished, solved: right, stars });
        render();
        if (finished) setTimeout(() => onDone(), 1600);
    }

    render();
    const onResize = () => render();
    window.addEventListener('resize', onResize);
    if (!finished && matchMedia('(pointer: fine)').matches) setTimeout(() => input.focus({ preventScroll: true }), 300);
    return () => window.removeEventListener('resize', onResize);
}
