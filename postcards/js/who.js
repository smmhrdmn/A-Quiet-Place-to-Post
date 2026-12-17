// stage 3: who's who. a small logic grid, generated per day and checked by
// brute force so there is always exactly one answer.
import { rng, shuffle, pick, weekday, el, fmtTime } from './util.js';

const NAMES = ['Ada', 'Bea', 'Cleo', 'Dot', 'Eli', 'Fern', 'Gus', 'Hal', 'Ines', 'June', 'Kit', 'Lou', 'Mae', 'Nico', 'Otto', 'Pip', 'Rosa', 'Theo', 'Wren', 'Ivy', 'Sol', 'Bo'];

// each category: values, and how to talk about it
const CATS = {
    drink: { title: 'ordered', values: ['tea', 'coffee', 'cocoa', 'lemonade', 'juice'], pos: v => `ordered ${v}`, neg: v => `didn't order ${v}`, desc: v => `the one who ordered ${v}` },
    souvenir: { title: 'bought', values: ['a magnet', 'a scarf', 'a teacup', 'a postcard', 'a candle'], short: v => v.replace(/^an? /, ''), pos: v => `bought ${v}`, neg: v => `didn't buy ${v}`, desc: v => `whoever bought ${v}` },
    travel: { title: 'came by', values: ['train', 'ferry', 'bike', 'bus', 'foot'], pos: v => v === 'foot' ? 'came on foot' : `came by ${v}`, neg: v => v === 'foot' ? "didn't walk" : `didn't come by ${v}`, desc: v => v === 'foot' ? 'the one who walked' : `whoever came by ${v}` },
    reading: { title: 'reading', values: ['poems', 'a mystery', 'a map', 'letters', 'a zine'], short: v => v.replace(/^an? /, ''), pos: v => `was reading ${v}`, neg: v => `wasn't reading ${v}`, desc: v => `the one reading ${v}` },
    time: { title: 'arrived', ordered: true, values: ['8am', '9am', '10am', '11am', 'noon'], pos: v => `arrived at ${v}`, neg: v => `didn't arrive at ${v}`, desc: v => `whoever arrived at ${v}` },
};
const SETTINGS = ['at a café', 'on the station platform', 'at the harbour', 'in a little bookshop', 'at the market', 'at a hostel breakfast table', 'by the fountain'];

// weekday difficulty: [people, categories]
const LEVELS = [[3, 2], [3, 2], [4, 2], [4, 2], [4, 2], [4, 3], [4, 3]];

function permutations(n) {
    const out = [], a = [...Array(n).keys()];
    const go = k => {
        if (k === n) { out.push(a.slice()); return; }
        for (let i = k; i < n; i++) { [a[k], a[i]] = [a[i], a[k]]; go(k + 1); [a[k], a[i]] = [a[i], a[k]]; }
    };
    go(0); return out;
}

// entity: {kind:'p', p} a named person, or {kind:'a', cat, v} described by an attribute
function who(ent, sol) {
    if (ent.kind === 'p') return ent.p;
    return sol[ent.cat].indexOf(ent.v);
}
function holds(clue, sol, timeIdx) {
    const a = who(clue.a, sol);
    switch (clue.type) {
        case 'same': return a === who(clue.b, sol);
        case 'diff': return a !== who(clue.b, sol);
        case 'before': return sol[timeIdx][a] < sol[timeIdx][who(clue.b, sol)];
        case 'right-after': return sol[timeIdx][a] === sol[timeIdx][who(clue.b, sol)] + 1;
    }
}

export function generateWho(iso, placeName) {
    const [n, k] = LEVELS[weekday(iso)];
    for (let attempt = 0; attempt < 50; attempt++) {
        const r = rng(`who:${iso}:${attempt}`);
        const people = shuffle(r, NAMES).slice(0, n);
        // time is great for clue variety, so include it on bigger days
        const keys = shuffle(r, Object.keys(CATS).filter(c => c !== 'time'));
        const catKeys = (k >= 2 && r() < 0.7 ? ['time', ...keys] : keys).slice(0, k);
        const cats = catKeys.map(key => {
            const def = CATS[key];
            const values = def.ordered ? def.values.slice(0, n) : shuffle(r, def.values).slice(0, n);
            return { key, ...def, values };
        });
        // solution: sol[catIndex][person] = valueIndex
        const sol = cats.map(() => shuffle(r, [...Array(n).keys()]));
        const timeIdx = cats.findIndex(c => c.ordered);

        // build a pool of true clues
        const ents = [...people.map((_, p) => ({ kind: 'p', p })), ...cats.flatMap((c, ci) => c.values.map((_, v) => ({ kind: 'a', cat: ci, v })))];
        const pool = [];
        for (let i = 0; i < ents.length; i++) for (let j = 0; j < ents.length; j++) {
            if (i === j) continue;
            const a = ents[i], b = ents[j];
            if (a.kind === 'p' && b.kind === 'p') continue;
            if (a.kind === 'a' && b.kind === 'a' && a.cat === b.cat) continue;
            if (timeIdx >= 0 && ((a.kind === 'a' && a.cat === timeIdx) || (b.kind === 'a' && b.cat === timeIdx))) {
                // equality with a time value is fine, comparisons need non-time descriptors
            }
            for (const type of ['same', 'diff', 'before', 'right-after']) {
                if ((type === 'before' || type === 'right-after')) {
                    if (timeIdx < 0) continue;
                    if ((a.kind === 'a' && a.cat === timeIdx) || (b.kind === 'a' && b.cat === timeIdx)) continue;
                }
                if (type === 'same' && i > j) continue; // symmetric
                if (type === 'diff' && i > j) continue;
                const clue = { type, a, b };
                if (holds(clue, sol, timeIdx)) pool.push(clue);
            }
        }
        // all candidate solutions
        const perms = permutations(n);
        let cands = [[]];
        for (let c = 0; c < k; c++) cands = cands.flatMap(s => perms.map(p => [...s, p]));

        const chosen = [];
        let remaining = cands;
        // prefer linking and timing clues; "didn't" clues and plain giveaways come later
        const weight = c => r() + (c.type === 'diff' ? 0.75 : 0) + (c.type === 'same' && (c.a.kind === 'p' || c.b.kind === 'p') ? 0.45 : 0);
        const order = pool.map(c => [weight(c), c]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
        for (const clue of order) {
            const next = remaining.filter(s => holds(clue, s, timeIdx));
            if (next.length < remaining.length) { chosen.push(clue); remaining = next; }
            if (remaining.length === 1) break;
        }
        if (remaining.length !== 1) continue;
        // drop anything redundant
        for (let i = chosen.length - 1; i >= 0; i--) {
            const without = chosen.filter((_, j) => j !== i);
            const count = cands.filter(s => without.every(c => holds(c, s, timeIdx))).length;
            if (count === 1) chosen.splice(i, 1);
        }
        const clues = shuffle(r, chosen).map(c => phrase(c, people, cats));
        const setting = pick(rng(`setting:${iso}`), SETTINGS);
        return { people, cats, sol, clues, intro: `${n} travellers met ${setting} in ${placeName}.` };
    }
    throw new Error('could not build a logic puzzle');
}

function phrase(clue, people, cats) {
    const name = e => e.kind === 'p' ? people[e.p] : cats[e.cat].desc(cats[e.cat].values[e.v]);
    const cap = s => s[0].toUpperCase() + s.slice(1);
    const { a, b, type } = clue;
    if (type === 'same' || type === 'diff') {
        // phrase as "<subject> <predicate of the other>" where possible
        let subj = a, obj = b;
        if (obj.kind === 'p') [subj, obj] = [obj, subj];
        const c = cats[obj.cat];
        return cap(`${name(subj)} ${type === 'same' ? c.pos(c.values[obj.v]) : c.neg(c.values[obj.v])}.`);
    }
    if (type === 'before') return cap(`${name(a)} arrived earlier than ${name(b)}.`);
    if (type === 'right-after') return cap(`${name(a)} arrived an hour after ${name(b)}.`);
}

export function starsForWho(mistakes) {
    return mistakes === 0 ? 3 : mistakes === 1 ? 2 : 1;
}

// ---------------- UI ----------------
export function mountWho(root, iso, placeName, saved, onSave, onDone) {
    const pz = generateWho(iso, placeName);
    const n = pz.people.length;
    // marks[catIndex][person][value] = 0 empty, 1 cross, 2 dot
    const marks = saved.marks || pz.cats.map(() => pz.people.map(() => Array(n).fill(0)));
    let mistakes = saved.mistakes || 0;
    let finished = !!saved.done;
    const startedAt = performance.now() - (saved.elapsed || 0);

    const clueList = el('ol', { class: 'clues' }, pz.clues.map(c => el('li', { onclick: e => e.currentTarget.classList.toggle('struck') }, c)));
    const table = el('table', { class: 'logic-grid' });
    const msg = el('p', { class: 'stage-msg' });
    const check = el('button', { class: 'btn', onclick: () => submit() }, 'send it');
    root.append(
        el('p', { class: 'stage-intro' }, pz.intro + ' work out who did what.'),
        el('div', { class: 'postcard-back' }, clueList),
        el('div', { class: 'grid-scroll' }, table),
        el('p', { class: 'grid-help' }, 'tap once for ✕, twice for ●. tap a clue to cross it off.'),
        el('div', { class: 'stage-actions' }, check), msg
    );

    const label = (c, v) => (c.short ? c.short(v) : v);
    function autoCross(ci, p, v) {
        if (marks[ci][p][v] !== 0) return false;
        for (let x = 0; x < n; x++) if (x !== v && marks[ci][p][x] === 2) return true;
        for (let q = 0; q < n; q++) if (q !== p && marks[ci][q][v] === 2) return true;
        return false;
    }
    function render() {
        table.innerHTML = '';
        const head1 = el('tr', {}, el('th', {}));
        const head2 = el('tr', {}, el('th', {}));
        pz.cats.forEach((c, ci) => {
            head1.append(el('th', { colspan: n, class: 'cat-head' + (ci ? ' cat-start' : '') }, c.title));
            c.values.forEach((v, vi) => head2.append(el('th', { class: 'val-head' + (vi === 0 && ci ? ' cat-start' : '') }, el('span', {}, label(c, v)))));
        });
        table.append(head1, head2);
        pz.people.forEach((name, p) => {
            const tr = el('tr', {}, el('th', { class: 'person' }, name));
            pz.cats.forEach((c, ci) => c.values.forEach((_, v) => {
                const m = marks[ci][p][v], auto = autoCross(ci, p, v);
                const td = el('td', {
                    class: 'cell' + (v === 0 && ci ? ' cat-start' : '') + (m === 2 ? ' dot' : m === 1 ? ' cross' : auto ? ' auto' : ''),
                    onclick: () => { if (finished) return; marks[ci][p][v] = (m + 1) % 3; persist(); render(); },
                }, m === 2 ? '●' : (m === 1 || auto) ? '✕' : '');
                tr.append(td);
            }));
            table.append(tr);
        });
        const complete = marks.every(cat => cat.every(row => row.filter(x => x === 2).length === 1));
        check.disabled = !complete || finished;
        if (finished) {
            check.style.display = 'none';
            msg.innerHTML = `solved${mistakes ? ` with ${mistakes} wrong ${mistakes === 1 ? 'try' : 'tries'}` : ' on the first try'} · ${fmtTime(saved.elapsed || (performance.now() - startedAt))}`;
        } else if (!msg.dataset.sticky) {
            msg.textContent = complete ? 'looks complete. send it?' : '';
        }
    }
    function persist(extra = {}) {
        onSave({ marks, mistakes, elapsed: performance.now() - startedAt, done: finished, ...extra });
    }
    function submit() {
        const right = pz.cats.every((_, ci) => pz.people.every((_, p) => marks[ci][p][pz.sol[ci][p]] === 2));
        if (!right) {
            mistakes++;
            msg.dataset.sticky = '1';
            msg.textContent = 'not quite. something\'s mixed up';
            table.classList.add('shake'); setTimeout(() => table.classList.remove('shake'), 400);
            setTimeout(() => { delete msg.dataset.sticky; }, 2500);
            persist();
            return;
        }
        finished = true;
        saved.elapsed = performance.now() - startedAt;
        persist({ done: true, elapsed: saved.elapsed, stars: starsForWho(mistakes) });
        render();
        setTimeout(() => onDone(), 1200);
    }
    render();
    return () => {};
}
