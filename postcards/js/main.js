import { todayIso, dayNumber, prettyDate, loadDay, saveDay, loadAll, isDayComplete, streakFor, el, fmtTime, addDays, parseIso } from './util.js';
import { mountPack } from './pack.js';
import { mountWhere, placeFor, drawMap, MAX_GUESSES } from './where.js';
import { mountWho } from './who.js';

const app = document.getElementById('app');
const today = todayIso();
let cleanup = () => {};

const STAGES = [
    { key: 'pack', title: 'pack', blurb: 'fit everything in the suitcase' },
    { key: 'where', title: 'where', blurb: 'find where the postcard is from' },
    { key: 'who', title: 'who', blurb: 'a little logic puzzle on the back' },
];

const stars = n => '❀'.repeat(n) + '·'.repeat(3 - n);

function stageStatus(day, key) {
    const s = day[key];
    if (!s || !s.done) return null;
    if (key === 'pack') return { stars: s.stars ?? 1, text: `${s.moves} moves` };
    if (key === 'where') return { stars: s.stars ?? 0, text: s.solved ? `${s.guesses.length}/${MAX_GUESSES}` : 'missed it' };
    if (key === 'who') return { stars: s.stars ?? 1, text: fmtTime(s.elapsed || 0) };
}
function nextStage(day) {
    return STAGES.find(s => !(day[s.key] && day[s.key].done));
}

function show(view) {
    cleanup(); cleanup = () => {};
    app.innerHTML = '';
    app.classList.remove('fade-in'); void app.offsetWidth; app.classList.add('fade-in');
    window.scrollTo(0, 0);
    view();
}

// ---------------- home ----------------
function home() {
    const day = loadDay(today);
    const done = isDayComplete(day);
    const streak = streakFor(today);
    const nxt = nextStage(day);

    app.append(el('section', { class: 'today' },
        el('p', { class: 'eyebrow' }, `no. ${dayNumber(today)} · ${prettyDate(today).toLowerCase()}`),
        el('h1', { class: 'title' }, done ? 'postcard sent' : 'a postcard is on its way'),
        el('p', { class: 'lede' }, done ? 'see you tomorrow ♡' : 'pack, find where it\'s from, then solve the note on the back.'),
    ));

    if (done) {
        app.append(postcard(today), shareRow(today), countdown());
    } else {
        const list = el('ol', { class: 'stages' });
        STAGES.forEach((s, i) => {
            const st = stageStatus(day, s.key);
            const locked = !st && nxt && nxt.key !== s.key;
            list.append(el('li', { class: 'stage-row' + (st ? ' done' : '') + (locked ? ' locked' : ''), onclick: () => { if (!locked) show(() => stage(s.key)); } },
                el('span', { class: 'stage-num' }, String(i + 1)),
                el('span', { class: 'stage-name' }, s.title, el('small', {}, s.blurb)),
                el('span', { class: 'stage-status' }, st ? stars(st.stars) : locked ? '○' : '→'),
            ));
        });
        app.append(list, el('div', { class: 'stage-actions' },
            el('button', { class: 'btn btn-big', onclick: () => show(() => stage(nxt.key)) }, Object.keys(day).length ? 'continue' : 'begin')));
    }
    app.append(el('p', { class: 'streak' }, streak ? `streak ${streak} ❀` : ''));
}

function countdown() {
    const p = el('p', { class: 'countdown' });
    const tick = () => {
        const now = new Date(), next = parseIso(addDays(today, 1));
        const ms = Math.max(0, next - now);
        const h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60;
        p.textContent = `next postcard in ${h}h ${String(m).padStart(2, '0')}m`;
    };
    tick();
    const t = setInterval(tick, 30000);
    const prev = cleanup; cleanup = () => { prev(); clearInterval(t); };
    return p;
}

// ---------------- a stage ----------------
function stage(key) {
    const meta = STAGES.find(s => s.key === key);
    const idx = STAGES.indexOf(meta);
    const body = el('div', { class: 'stage-body' });
    app.append(
        el('div', { class: 'stage-head' },
            el('button', { class: 'link', onclick: () => show(home) }, '← today'),
            el('span', { class: 'eyebrow' }, `${idx + 1} of 3`)),
        el('h1', { class: 'title' }, meta.title),
        body
    );
    const day = loadDay(today);
    const save = patch => saveDay(today, { [key]: { ...(loadDay(today)[key] || {}), ...patch } });
    const after = () => {
        const d = loadDay(today);
        const nxt = nextStage(d);
        show(nxt ? () => interlude(nxt.key) : home);
    };
    if (key === 'pack') cleanup = mountPack(body, today, day.pack || {}, save, after);
    if (key === 'where') cleanup = mountWhere(body, today, day.where || {}, save, after);
    if (key === 'who') cleanup = mountWho(body, today, placeFor(today).n, day.who || {}, save, after);
}

// a tiny pause between stages
function interlude(key) {
    const lines = {
        where: ['suitcase packed ❀', 'a postcard slips under the door…'],
        who: ['found it ❀', 'there\'s a note scribbled on the back…'],
    };
    const day = loadDay(today);
    const [a, b] = key === 'who' && day.where && !day.where.solved ? ['so close ♡', 'there\'s a note scribbled on the back…'] : lines[key];
    app.append(el('section', { class: 'interlude' },
        el('p', { class: 'title' }, a),
        el('p', { class: 'lede' }, b),
        el('button', { class: 'btn btn-big', onclick: () => show(() => stage(key)) }, 'keep going')));
}

// ---------------- the postcard ----------------
function postcard(iso, { small = false } = {}) {
    const day = loadDay(iso);
    const place = placeFor(iso);
    const canvas = el('canvas', { class: 'dotmap' });
    const card = el('div', { class: 'card' + (small ? ' card-small' : '') },
        el('div', { class: 'card-front' },
            el('p', { class: 'card-greet' }, 'greetings from'),
            el('h2', { class: 'card-place' }, place.n),
            el('p', { class: 'card-country' }, place.c),
            canvas,
            el('div', { class: 'stamp' }, el('span', {}, '✎♡❀'), el('small', {}, `no. ${dayNumber(iso)}`))),
        small ? null : el('div', { class: 'card-back' },
            STAGES.map(s => {
                const st = stageStatus(day, s.key) || { stars: 0, text: '—' };
                return el('div', { class: 'card-line' }, el('span', {}, s.title), el('span', { class: 'card-stars' }, stars(st.stars)), el('span', { class: 'card-detail' }, st.text));
            }),
            el('p', { class: 'card-date' }, prettyDate(iso).toLowerCase()))
    );
    requestAnimationFrame(() => drawMap(canvas, { reveal: place }));
    return card;
}

function shareText(iso) {
    const day = loadDay(iso);
    const lines = STAGES.map(s => {
        const st = stageStatus(day, s.key) || { stars: 0, text: '' };
        return `${s.title.padEnd(6)}${stars(st.stars)}  ${st.text}`;
    });
    const streak = streakFor(iso);
    return [`postcards no. ${dayNumber(iso)} ✎♡❀`, ...lines, streak > 1 ? `streak ${streak}` : null, location.origin + '/postcards/'].filter(Boolean).join('\n');
}

function shareRow(iso) {
    const note = el('p', { class: 'share-note' });
    const flash = t => { note.textContent = t; setTimeout(() => (note.textContent = ''), 2500); };
    return el('div', { class: 'share' },
        el('pre', { class: 'share-preview' }, shareText(iso)),
        el('div', { class: 'stage-actions' },
            el('button', { class: 'btn', onclick: async () => {
                const text = shareText(iso);
                try {
                    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ text });
                    else { await navigator.clipboard.writeText(text); flash('copied ♡'); }
                } catch { /* closed the share sheet */ }
            } }, 'share'),
            el('button', { class: 'btn btn-quiet', onclick: async () => {
                try {
                    const blob = await cardImage(iso);
                    const file = new File([blob], `postcard-${dayNumber(iso)}.png`, { type: 'image/png' });
                    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file] });
                    else {
                        const a = el('a', { href: URL.createObjectURL(blob), download: file.name });
                        document.body.append(a); a.click(); a.remove();
                        flash('saved ♡');
                    }
                } catch { /* cancelled */ }
            } }, 'save image')),
        note);
}

// renders a portrait postcard image for stories
async function cardImage(iso) {
    await document.fonts.ready;
    const day = loadDay(iso), place = placeFor(iso);
    const W = 1080, H = 1350;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#ffc8dc'; ctx.fillRect(0, 0, W, H);
    // card
    ctx.fillStyle = '#fff6f9'; ctx.shadowColor = 'rgba(42,24,24,0.12)'; ctx.shadowBlur = 40; ctx.shadowOffsetY = 12;
    roundRect(ctx, 90, 120, W - 180, H - 240, 18); ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(255,105,180,0.35)'; ctx.setLineDash([10, 10]); ctx.lineWidth = 3;
    roundRect(ctx, 120, 150, W - 240, H - 300, 10); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#2a1818'; ctx.textAlign = 'left';
    ctx.font = 'italic 44px "Cormorant Garamond", Georgia, serif'; ctx.fillText('greetings from', 170, 260);
    let size = 120; ctx.font = `500 ${size}px "Cormorant Garamond", Georgia, serif`;
    while (ctx.measureText(place.n).width > W - 340 && size > 60) { size -= 6; ctx.font = `500 ${size}px "Cormorant Garamond", Georgia, serif`; }
    ctx.fillText(place.n, 165, 260 + size);
    ctx.font = '300 30px "IBM Plex Mono", monospace'; ctx.fillStyle = '#6a5757';
    ctx.fillText(place.c.toLowerCase(), 170, 320 + size);
    // map
    const mc = document.createElement('canvas');
    drawMap(mc, { reveal: place, width: W - 340, dpr: 1 });
    ctx.drawImage(mc, 170, 400 + size);
    // stamp
    ctx.save(); ctx.translate(W - 250, 200); ctx.rotate(0.06);
    ctx.strokeStyle = '#ff69b4'; ctx.lineWidth = 3; ctx.setLineDash([6, 5]); ctx.strokeRect(-70, -50, 140, 140); ctx.setLineDash([]);
    ctx.fillStyle = '#ff69b4'; ctx.textAlign = 'center'; ctx.font = '400 34px "IBM Plex Mono", monospace'; ctx.fillText('✎♡❀', 0, 20);
    ctx.font = '300 22px "IBM Plex Mono", monospace'; ctx.fillText(`no. ${dayNumber(iso)}`, 0, 60); ctx.restore();
    // scores
    ctx.textAlign = 'left';
    let y = H - 420;
    ctx.strokeStyle = 'rgba(42,24,24,0.15)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(170, y - 60); ctx.lineTo(W - 170, y - 60); ctx.stroke();
    for (const s of STAGES) {
        const st = stageStatus(day, s.key) || { stars: 0, text: '' };
        ctx.fillStyle = '#2a1818'; ctx.font = '400 36px "IBM Plex Mono", monospace'; ctx.fillText(s.title, 170, y);
        ctx.fillStyle = '#ff69b4'; ctx.fillText(stars(st.stars), 420, y);
        ctx.fillStyle = '#6a5757'; ctx.font = '300 32px "IBM Plex Mono", monospace'; ctx.textAlign = 'right'; ctx.fillText(st.text, W - 170, y); ctx.textAlign = 'left';
        y += 70;
    }
    ctx.fillStyle = '#6a5757'; ctx.font = 'italic 34px "Cormorant Garamond", Georgia, serif'; ctx.textAlign = 'center';
    ctx.fillText(prettyDate(iso).toLowerCase(), W / 2, H - 165);
    return new Promise(res => cv.toBlob(res, 'image/png'));
}
function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------------- album ----------------
function album() {
    const all = loadAll();
    const days = Object.keys(all.days).filter(d => isDayComplete(all.days[d])).sort().reverse();
    app.append(
        el('div', { class: 'stage-head' }, el('button', { class: 'link', onclick: () => show(home) }, '← today'), el('span', { class: 'eyebrow' }, `${days.length} sent`)),
        el('h1', { class: 'title' }, 'album'));
    if (!days.length) { app.append(el('p', { class: 'lede' }, 'your postcards will collect here ♡')); return; }
    const grid = el('div', { class: 'album' });
    for (const d of days) {
        const c = postcard(d, { small: true });
        c.addEventListener('click', () => show(() => {
            app.append(el('div', { class: 'stage-head' }, el('button', { class: 'link', onclick: () => show(album) }, '← album')), postcard(d), shareRow(d));
        }));
        grid.append(c);
    }
    app.append(grid);
}

document.getElementById('nav-album').addEventListener('click', e => { e.preventDefault(); show(album); });
document.getElementById('nav-today').addEventListener('click', e => { e.preventDefault(); show(home); });
show(home);
