// stage 1: pack the suitcase. a polyomino fill puzzle that is always solvable,
// because we cut the board into pieces first and then hand them over shuffled.
import { rng, randInt, shuffle, pick, weekday, el, fmtTime } from './util.js';

const ITEMS = ['☕', '📚', '🧣', '📷', '🌷', '🎧', '🍋', '🕯️', '🧦', '✉️', '🗝️', '🧴', '🍓', '🎀', '🪥', '🩰', '🧸', '🌂'];
const COLORS = ['#f7b5cd', '#ffd8b1', '#cfe6b8', '#bcdaf0', '#dcc8f2', '#fff0a8', '#f6c6ba', '#c6ece4'];

// difficulty by weekday: monday gentle, sunday chunky
const LEVELS = [
    { w: 4, h: 4, holes: 0, min: 2, max: 4 },
    { w: 5, h: 4, holes: 0, min: 3, max: 4 },
    { w: 5, h: 4, holes: 1, min: 3, max: 5 },
    { w: 5, h: 5, holes: 1, min: 3, max: 5 },
    { w: 5, h: 5, holes: 2, min: 3, max: 5 },
    { w: 6, h: 5, holes: 2, min: 4, max: 5 },
    { w: 6, h: 5, holes: 3, min: 4, max: 6 },
];

export function normalize(cells) {
    const minR = Math.min(...cells.map(c => c[0])), minC = Math.min(...cells.map(c => c[1]));
    return cells.map(([r, c]) => [r - minR, c - minC]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}
export function rotate(cells) {
    return normalize(cells.map(([r, c]) => [c, -r]));
}

export function generatePack(iso) {
    const L = LEVELS[weekday(iso)];
    for (let attempt = 0; attempt < 500; attempt++) {
        const r = rng(`pack:${iso}:${attempt}`);
        const grid = Array.from({ length: L.h }, () => Array(L.w).fill(-1));
        // holes: never on the edge row/col corners twice, just random interior-ish cells
        const holes = [];
        while (holes.length < L.holes) {
            const hr = randInt(r, 0, L.h - 1), hc = randInt(r, 0, L.w - 1);
            if (grid[hr][hc] === -1) { grid[hr][hc] = -2; holes.push([hr, hc]); }
        }
        const pieces = [];
        let ok = true;
        const free = () => { for (let i = 0; i < L.h; i++) for (let j = 0; j < L.w; j++) if (grid[i][j] === -1) return [i, j]; return null; };
        let start;
        while ((start = free())) {
            const id = pieces.length, target = randInt(r, L.min, L.max);
            const cells = [start]; grid[start[0]][start[1]] = id;
            while (cells.length < target) {
                const opts = [];
                for (const [cr, cc] of cells) for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nr = cr + dr, nc = cc + dc;
                    if (nr >= 0 && nr < L.h && nc >= 0 && nc < L.w && grid[nr][nc] === -1) opts.push([nr, nc]);
                }
                if (!opts.length) break;
                const [nr, nc] = pick(r, opts); grid[nr][nc] = id; cells.push([nr, nc]);
            }
            if (cells.length < 2) { ok = false; break; }
            pieces.push(cells);
        }
        if (!ok) continue;
        // monominoes rejected above; make sure there's a little variety in shape
        if (pieces.length < 3) continue;
        const items = shuffle(r, ITEMS), colors = shuffle(r, COLORS);
        const out = shuffle(r, pieces.map((cells, i) => {
            let shape = normalize(cells);
            const turns = randInt(r, 0, 3);
            for (let t = 0; t < turns; t++) shape = rotate(shape);
            return { id: i, shape, item: items[i % items.length], color: colors[i % colors.length] };
        }));
        return { w: L.w, h: L.h, holes, pieces: out, par: out.length };
    }
    throw new Error('could not build a suitcase');
}

export function starsForPack(moves, par) {
    return moves <= par ? 3 : moves <= par + 3 ? 2 : 1;
}

// ---------------- UI ----------------
export function mountPack(root, iso, saved, onSave, onDone) {
    const puzzle = generatePack(iso);
    const state = {
        placed: saved.placed || {},              // id -> {r, c, shape}
        shapes: saved.shapes || {},              // id -> shape (rotation in tray)
        moves: saved.moves || 0,
        elapsed: saved.elapsed || 0,
    };
    const startedAt = performance.now() - state.elapsed;
    const shapeOf = p => state.placed[p.id]?.shape || state.shapes[p.id] || p.shape;

    const boardWrap = el('div', { class: 'suitcase-wrap' });
    const board = el('div', { class: 'suitcase' });
    const tray = el('div', { class: 'tray' });
    const meta = el('div', { class: 'stage-meta' });
    boardWrap.append(el('div', { class: 'suitcase-handle' }), board);
    root.append(
        el('p', { class: 'stage-intro' }, 'fit everything in. drag to place, tap to turn.'),
        boardWrap, meta, tray
    );

    let cell = 48;
    function measure() {
        const avail = Math.min(root.clientWidth || 360, 520) - 24;
        const tall = (window.innerHeight || 700) * 0.36; // keep suitcase + tray on one screen
        cell = Math.max(32, Math.min(60, Math.floor(avail / puzzle.w), Math.floor(tall / puzzle.h)));
        board.style.setProperty('--cell', cell + 'px');
        board.style.width = cell * puzzle.w + 'px';
        board.style.height = cell * puzzle.h + 'px';
        tray.style.setProperty('--cell', Math.round(cell * 0.62) + 'px');
    }

    function occupancy(exceptId) {
        const g = Array.from({ length: puzzle.h }, () => Array(puzzle.w).fill(null));
        for (const [hr, hc] of puzzle.holes) g[hr][hc] = 'hole';
        for (const [id, p] of Object.entries(state.placed)) {
            if (+id === exceptId) continue;
            for (const [dr, dc] of p.shape) g[p.r + dr][p.c + dc] = +id;
        }
        return g;
    }
    function fits(shape, r, c, exceptId) {
        const g = occupancy(exceptId);
        return shape.every(([dr, dc]) => {
            const rr = r + dr, cc = c + dc;
            return rr >= 0 && rr < puzzle.h && cc >= 0 && cc < puzzle.w && g[rr][cc] === null;
        });
    }

    function pieceEl(p, shape) {
        const rows = Math.max(...shape.map(s => s[0])) + 1, cols = Math.max(...shape.map(s => s[1])) + 1;
        const e = el('div', { class: 'piece', 'data-id': p.id });
        e.style.width = `calc(var(--cell) * ${cols})`;
        e.style.height = `calc(var(--cell) * ${rows})`;
        shape.forEach(([r, c], i) => {
            const b = el('div', { class: 'piece-cell' });
            b.style.left = `calc(var(--cell) * ${c})`;
            b.style.top = `calc(var(--cell) * ${r})`;
            b.style.background = p.color;
            // soften internal seams so a piece reads as one object
            const has = (dr, dc) => shape.some(s => s[0] === r + dr && s[1] === c + dc);
            b.style.borderTopLeftRadius = (!has(-1, 0) && !has(0, -1)) ? '8px' : '2px';
            b.style.borderTopRightRadius = (!has(-1, 0) && !has(0, 1)) ? '8px' : '2px';
            b.style.borderBottomLeftRadius = (!has(1, 0) && !has(0, -1)) ? '8px' : '2px';
            b.style.borderBottomRightRadius = (!has(1, 0) && !has(0, 1)) ? '8px' : '2px';
            if (i === Math.floor(shape.length / 2)) b.append(el('span', { class: 'piece-item' }, p.item));
            e.append(b);
        });
        e.addEventListener('pointerdown', ev => startDrag(ev, p, e));
        return e;
    }

    function render() {
        measure();
        board.innerHTML = '';
        tray.innerHTML = '';
        for (let r = 0; r < puzzle.h; r++) for (let c = 0; c < puzzle.w; c++) {
            const hole = puzzle.holes.some(h => h[0] === r && h[1] === c);
            const s = el('div', { class: 'slot' + (hole ? ' slot-hole' : '') });
            s.style.left = c * cell + 'px'; s.style.top = r * cell + 'px';
            board.append(s);
        }
        for (const p of puzzle.pieces) {
            const pl = state.placed[p.id];
            if (pl) {
                const e = pieceEl(p, pl.shape);
                e.classList.add('on-board');
                e.style.left = pl.c * cell + 'px'; e.style.top = pl.r * cell + 'px';
                board.append(e);
            } else {
                tray.append(el('div', { class: 'tray-slot' }, pieceEl(p, shapeOf(p))));
            }
        }
        meta.textContent = `${state.moves} move${state.moves === 1 ? '' : 's'} · par ${puzzle.par}`;
    }

    function persist(done = false) {
        state.elapsed = performance.now() - startedAt;
        onSave({ placed: state.placed, shapes: state.shapes, moves: state.moves, elapsed: state.elapsed, done, par: puzzle.par });
    }

    let drag = null;
    function startDrag(ev, p, srcEl) {
        if (finished) return;
        ev.preventDefault();
        const rect = srcEl.getBoundingClientRect();
        const shape = shapeOf(p);
        const srcCell = srcEl.classList.contains('on-board') ? cell : Math.round(cell * 0.62);
        // which cell of the piece was grabbed
        const gr = Math.floor((ev.clientY - rect.top) / srcCell), gc = Math.floor((ev.clientX - rect.left) / srcCell);
        const grab = shape.reduce((best, s) => {
            const d = Math.abs(s[0] - gr) + Math.abs(s[1] - gc);
            return d < best.d ? { s, d } : best;
        }, { s: shape[0], d: 99 }).s;
        drag = { p, srcEl, shape, grab, x0: ev.clientX, y0: ev.clientY, t0: performance.now(), moved: false, ghost: null, target: null, pointerId: ev.pointerId };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
    }
    function onMove(ev) {
        if (!drag) return;
        const dx = ev.clientX - drag.x0, dy = ev.clientY - drag.y0;
        if (!drag.moved && Math.hypot(dx, dy) < 6) return;
        if (!drag.moved) {
            drag.moved = true;
            drag.ghost = pieceEl(drag.p, drag.shape);
            drag.ghost.classList.add('ghost');
            drag.ghost.style.setProperty('--cell', cell + 'px');
            document.body.append(drag.ghost);
            drag.srcEl.classList.add('lifted');
        }
        // the grabbed cell sits a little above the finger so you can see it
        const lift = ev.pointerType === 'touch' ? cell * 0.9 : 0;
        const gx = ev.clientX - (drag.grab[1] + 0.5) * cell, gy = ev.clientY - (drag.grab[0] + 0.5) * cell - lift;
        drag.ghost.style.transform = `translate(${gx}px, ${gy}px)`;
        const br = board.getBoundingClientRect();
        const c = Math.round((gx - br.left) / cell), r = Math.round((gy - br.top) / cell);
        const ok = fits(drag.shape, r, c, drag.p.id);
        drag.target = ok ? { r, c } : null;
        drag.ghost.classList.toggle('ghost-ok', ok);
    }
    function onUp(ev) {
        if (!drag) return;
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        const d = drag; drag = null;
        if (d.ghost) d.ghost.remove();
        if (!d.moved) { turn(d.p); return; }
        if (d.target) {
            state.placed[d.p.id] = { r: d.target.r, c: d.target.c, shape: d.shape };
            state.moves++;
        } else if (state.placed[d.p.id]) {
            // dragged off the suitcase: back to the tray
            state.shapes[d.p.id] = state.placed[d.p.id].shape;
            delete state.placed[d.p.id];
        }
        render(); persist(); checkDone();
    }
    function turn(p) {
        const pl = state.placed[p.id];
        if (pl) {
            const ns = rotate(pl.shape);
            if (fits(ns, pl.r, pl.c, p.id)) pl.shape = ns;
            else { state.shapes[p.id] = ns; delete state.placed[p.id]; }
        } else {
            state.shapes[p.id] = rotate(shapeOf(p));
        }
        render(); persist();
    }

    let finished = false;
    function checkDone() {
        if (Object.keys(state.placed).length !== puzzle.pieces.length) return;
        finished = true;
        state.elapsed = performance.now() - startedAt;
        boardWrap.classList.add('packed');
        const stars = starsForPack(state.moves, puzzle.par);
        meta.textContent = `packed in ${state.moves} moves · ${fmtTime(state.elapsed)}`;
        onSave({ placed: state.placed, shapes: state.shapes, moves: state.moves, elapsed: state.elapsed, done: true, par: puzzle.par, stars });
        setTimeout(() => onDone(), 900);
    }

    render();
    const onResize = () => render();
    window.addEventListener('resize', onResize);
    if (saved.done) { finished = true; boardWrap.classList.add('packed'); meta.textContent = `packed in ${state.moves} moves`; }
    return () => window.removeEventListener('resize', onResize);
}
