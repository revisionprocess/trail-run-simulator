import { loadTrail } from './trail.js';
import { World } from './world.js';
import { loadGoogle, StreetView } from './streetview.js';
import { GOOGLE_MAPS_KEY, STREET_VIEW } from './config.js';

const $ = id => document.getElementById(id);
const store = { get: (k, d) => { try { return localStorage.getItem('run.' + k) ?? d; } catch { return d; } }, set: (k, v) => { try { v === null ? localStorage.removeItem('run.' + k) : localStorage.setItem('run.' + k, v); } catch { /* private mode */ } } };
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MI = 1609.344, FT = 3.28084;

const S = { trails: [], meta: null, trail: null, s: 0, time: 0, x: 1, running: false, picking: true, metric: store.get('metric') === '1', pace: +store.get('pace', 540), hills: store.get('hills', '1') === '1', sv: null, sound: false };
let world, wake = 0;

/* ---------- running ---------- */
// Energy cost of running on a slope (Minetti et al. 2002): same effort, slower uphill, a little quicker on gentle downhill.
const cost = i => 155.4 * i ** 5 - 30.4 * i ** 4 - 43.3 * i ** 3 + 46.3 * i ** 2 + 19.5 * i + 3.6;
export const speedAt = (pace, grade, hills) => MI / pace * (hills ? Math.max(.35, Math.min(1.18, 3.6 / cost(Math.max(-.35, Math.min(.35, grade))))) : 1);

const clock = t => { t = Math.floor(t); const h = t / 3600 | 0, m = (t / 60 | 0) % 60, s = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`; };
const dist = m => S.metric ? [(m / 1000).toFixed(m < 1e5 ? 2 : 1), 'km'] : [(m / MI).toFixed(2), 'mi'];
const height = m => S.metric ? [Math.round(m), 'm'] : [Math.round(m * FT).toLocaleString('en-US'), 'ft'];
const pace = v => [clock((S.metric ? 1000 : MI) / v), S.metric ? '/km' : '/mi'];
const put = (id, [v, u]) => { const e = $(id), k = v + u; if (e._k !== k) { e._k = k; e.innerHTML = `${v} <small>${u}</small>`; } };

function setRunning(v) {
  S.running = v; $('play').textContent = v ? 'Pause' : 'Run';
}
function begin() {
  if (!S.trail) return;
  S.picking = false; S.s = 0; S.time = 0; document.body.classList.remove('picking'); $('finish').hidden = true;
  if (S.sv) S.sv.reset();
  setRunning(true); layout(); drawMini(); drawProfile(); $('play').focus({ preventScroll: true });
}
function toPicker() { S.picking = true; setRunning(false); S.s = Math.min(S.s, S.trail.length * .5); $('finish').hidden = true; document.body.classList.add('picking'); if (S.sv) S.sv.reset(); layout(); }
function finish() {
  setRunning(false); $('finish').hidden = false;
  const [d, u] = dist(S.trail.length), [e, eu] = height(S.meta.gain);
  $('finishText').textContent = `${S.meta.name}: ${d} ${u} with ${e} ${eu} of climbing, in ${clock(S.time)}.`; $('again').focus();
}
function seek(f) { S.s = f * S.trail.length; S.time = 0; for (let a = 0; a < S.s; a += 20) S.time += Math.min(20, S.s - a) / speedAt(S.pace, S.trail.grade(a), S.hills); $('finish').hidden = true; if (S.sv) S.sv.reset(); }
function setSpeed(x) { S.x = x; for (const b of $('speeds').children) b.setAttribute('aria-pressed', +b.dataset.x === x); }

let last = 0, phase = 0, stride = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const real = Math.min(1, (now - last) / 1000 || 0), dt = Math.min(.1, real); last = now; // slow devices still keep true time
  const t = S.trail; if (!t) return;
  let v = 0;
  if (S.picking) { v = calm ? 0 : 1.6; S.s = (S.s + v * dt) % Math.max(1, t.length - 40); }
  else if (S.running) {
    // small steps, so hills count properly at 60×
    let left = real * S.x;
    while (left > 1e-6 && S.s < t.length) { const h = Math.min(.5, left); v = speedAt(S.pace, t.grade(S.s), S.hills); const m = Math.min(v * h, t.length - S.s); S.s += m; S.time += m / v; left -= h; }
    if (S.s >= t.length - .01) { S.s = t.length; finish(); }
  } else v = 0;
  const eff = S.running || S.picking ? v * (S.picking ? 1 : S.x) : 0, moving = S.running;
  if (moving) { phase += dt * 2.8 * Math.min(1.25, S.x === 1 ? 1 : 1.25); if (Math.floor(phase) !== stride) { stride = Math.floor(phase); step(); } }
  const amp = calm || !moving ? 0 : S.x > 10 ? .012 : S.x > 1 ? .025 : .04;
  if (S.sv && !S.picking) S.sv.update(S.s, Math.max(eff, 3));
  if (!(S.sv?.visible && now - S.svSince > 700)) world.render(S.s, eff, now, dt, { y: Math.abs(Math.sin(phase * Math.PI)) * amp * 1.4, x: Math.sin(phase * Math.PI) * amp * .7 });
  if (!S.picking) hud(v);
}
function hud(v) {
  const t = S.trail, g = t.grade(S.s);
  put('dist', dist(S.s)); if ($('time').textContent !== clock(S.time)) $('time').textContent = clock(S.time);
  put('now', pace(v || speedAt(S.pace, g, S.hills))); put('elev', height(t.elevation(S.s))); put('grade', [`${g < -.005 ? '−' : ''}${Math.abs(g * 100).toFixed(0)}`, '%']);
  const f = S.s / t.length; if (document.activeElement !== $('seek') || S.running) $('seek').value = f * 1000;
  $('clip')?.setAttribute('width', f * $('prof').clientWidth);
  const p = mini.at?.(S.s); if (p) { $('me').setAttribute('cx', p[0]); $('me').setAttribute('cy', p[1]); }
}

/* ---------- drawing ---------- */
const mini = {};
function drawMini() {
  const el = $('mini'), w = el.clientWidth, h = el.clientHeight, t = S.trail; if (!w || !h) { mini.at = null; return; }
  const p = []; for (let i = 0; i <= 160; i++) p.push(t.raw(t.length * i / 160));
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min((w - 16) / (x1 - x0 || 1), (h - 16) / (y1 - y0 || 1));
  const f = ([x, y]) => [w / 2 + (x - (x0 + x1) / 2) * k, h / 2 - (y - (y0 + y1) / 2) * k];
  mini.at = s => f(t.raw(s)).map(v => v.toFixed(1));
  el.innerHTML = `<path d="M${p.map(q => f(q).map(v => v.toFixed(1)).join()).join('L')}"/><circle id="me" r="6"/>`;
}
function drawProfile() {
  const el = $('prof'), w = el.clientWidth, h = el.clientHeight, t = S.trail; if (!w || !t) return;
  const n = Math.min(400, w / 2 | 0), v = Array.from({ length: n + 1 }, (_, i) => t.elevation(t.length * i / n)), lo = Math.min(...v), span = Math.max(30, Math.max(...v) - lo);
  const d = `M0,${h}L${v.map((e, i) => `${(i / n * w).toFixed(1)},${(h - 6 - (e - lo) / span * (h - 10)).toFixed(1)}`).join('L')}L${w},${h}Z`;
  el.innerHTML = `<clipPath id="cp"><rect id="clip" width="0" height="${h}"/></clipPath><path class="a" d="${d}"/><path class="b" d="${d}" clip-path="url(#cp)"/>`;
}
function drawMap() {
  const el = $('map'), w = el.clientWidth, h = el.clientHeight; if (!w || !S.county) return;
  const all = S.county.flat(), kx = Math.cos(40.7 * Math.PI / 180), x0 = Math.min(...all.map(p => p[0])), x1 = Math.max(...all.map(p => p[0])), y0 = Math.min(...all.map(p => p[1])), y1 = Math.max(...all.map(p => p[1]));
  const k = Math.min((w - 90) / ((x1 - x0) * kx), (h - 8) / (y1 - y0)), f = p => [(p[0] - x0) * kx * k + 62, h - 4 - (p[1] - y0) * k];
  const path = l => 'M' + l.map(p => f(p).map(v => v.toFixed(1)).join()).join('L');
  const town = (n, x, y) => { const [a, b] = f([x, y]); return `<circle class="m" cx="${a}" cy="${b}" r="2.5"/><text x="${a - 7}" y="${b + 4}" text-anchor="end">${n}</text>`; };
  const start = S.meta && f(S.meta.map[0]);
  el.innerHTML = S.county.map(p => `<path class="land" d="${path(p)}Z"/>`).join('') + town('Trinidad', -124.143, 41.059) + town('Eureka', -124.164, 40.802) + town('Shelter Cove', -124.073, 40.03)
    + S.trails.map(t => `<path class="t${t === S.meta ? ' sel' : ''}" d="${path(t.map)}"/>`).join('') + (start ? `<circle class="dot" cx="${start[0]}" cy="${start[1]}" r="6"/>` : '')
    + S.trails.map((t, i) => { const [a, b] = f(t.map[t.map.length >> 1]); return `<circle class="hit" data-i="${i}" cx="${a}" cy="${b}" r="11"/>`; }).join('');
}
function drawList() {
  $('list').innerHTML = S.trails.map((t, i) => { const [d, u] = dist(t.length), [g, gu] = height(t.gain);
    return `<label><input type="radio" name="trail" id="t-${t.id}" value="${i}"${t === S.meta ? ' checked' : ''}><b>${t.name}</b><i>${(+d).toFixed(1)} ${u}</i><small>${t.area}</small><small>${g} ${gu} up</small><p>${t.blurb}</p></label>`; }).join('');
}
function labels() {
  $('units').textContent = S.metric ? 'Use miles' : 'Use km'; $('pace').value = S.pace; $('paceOut').textContent = pace(MI / S.pace).join(' '); $('hills').checked = S.hills;
}
function layout() { const r = $('stage'); world.resize(r.clientWidth, r.clientHeight); S.sv?.resize(); drawMap(); if (S.trail && !S.picking) { drawMini(); drawProfile(); } }
function source() {
  $('source').textContent = S.sv ? (S.sv.visible ? 'Google Street View' : 'Drawn trail (no Street View here)') : 'Drawn trail on real terrain'; S.svSince = performance.now();
}
function fail(m) { $('error').textContent = m; $('error').hidden = !m; }

/* ---------- choosing ---------- */
async function pick(i, scroll) {
  const m = S.trails[i]; if (!m || m === S.meta) return;
  S.meta = m; const n = ++wake; $('start').disabled = true; $('start').textContent = 'Loading trail'; fail('');
  drawMap(); $('t-' + m.id).checked = true; if (scroll) $('t-' + m.id).parentElement.scrollIntoView({ block: 'nearest' });
  try {
    const t = await loadTrail(m.id); if (n !== wake) return;
    S.trail = t; S.s = Math.min(60, t.length * .1); world.hd = undefined; world.look.yaw = world.look.pitch = 0; world.setTrail(t); S.sv?.setTrail(t);
    $('trailName').textContent = m.name; $('start').disabled = false; $('start').textContent = 'Start running';
    try { history.replaceState(null, '', '#' + m.id); } catch { /* sandboxed */ }
  } catch (e) { if (n === wake) { fail(e.message + '. Pick the trail again to retry.'); S.meta = null; $('start').textContent = 'Start running'; } }
}

/* ---------- Street View key ---------- */
async function enableSV(key) {
  const maps = await loadGoogle(key);
  S.sv = new StreetView(maps, $('panoA'), $('panoB'), source); S.sv.look = world.look;
  if (S.trail) S.sv.setTrail(S.trail);
  $('svOpen').textContent = 'Street View is on'; source();
}
function svOff(msg) { S.sv?.reset(); S.sv = null; $('svOpen').textContent = 'Add Google Street View'; source(); if (msg) { $('svError').textContent = msg; if (!$('svDialog').open) $('svDialog').showModal(); } }
addEventListener('maps-auth-failure', () => svOff('Google rejected this key. Check that the Maps JavaScript API and billing are on, and that the key allows this site’s address.'));

/* ---------- sound ---------- */
let audio, noise;
function step() {
  if (!S.sound || !audio) return;
  const t = audio.currentTime, src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain(), soft = S.trail.surface === 'dirt' || S.trail.surface === 'beach';
  src.buffer = noise; f.type = 'lowpass'; f.frequency.value = (soft ? 520 : 1100) * (.85 + Math.random() * .3);
  g.gain.setValueAtTime(.32, t); g.gain.exponentialRampToValueAtTime(.001, t + (soft ? .15 : .08)); src.connect(f).connect(g).connect(audio.destination); src.start(t, Math.random() * .5, .2);
}
$('sound').onclick = () => {
  S.sound = !S.sound; $('sound').textContent = S.sound ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', S.sound);
  if (S.sound && !audio) { audio = new AudioContext(); noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  audio?.resume();
};

/* ---------- events ---------- */
$('list').onchange = e => pick(+e.target.value);
$('map').onclick = e => { const i = e.target.dataset?.i; if (i !== undefined) pick(+i, true); };
$('start').onclick = $('again').onclick = begin; $('back').onclick = toPicker;
$('play').onclick = () => { if (S.s >= S.trail.length) begin(); else setRunning(!S.running); };
$('speeds').onclick = e => { if (e.target.dataset.x) setSpeed(+e.target.dataset.x); };
$('pace').oninput = e => { S.pace = +e.target.value; store.set('pace', S.pace); labels(); };
$('hills').onchange = e => { S.hills = e.target.checked; store.set('hills', S.hills ? 1 : 0); };
$('units').onclick = () => { S.metric = !S.metric; store.set('metric', S.metric ? 1 : 0); labels(); drawList(); };
$('seek').oninput = e => seek(e.target.value / 1000);
$('svOpen').onclick = () => { $('svError').textContent = ''; $('svKey').value = store.get('key', ''); $('svRemove').hidden = !store.get('key', ''); $('svDialog').showModal(); };
$('svRemove').onclick = () => { store.set('key', null); location.reload(); };
$('svSave').onclick = async () => {
  const key = $('svKey').value.trim(); if (!key) { $('svError').textContent = 'Paste a key first.'; return; }
  if (window.google?.maps) { store.set('key', key); location.reload(); return; } // Google's script can only be loaded with one key per page
  $('svSave').disabled = true;
  try { await enableSV(key); store.set('key', key); $('svDialog').close(); } catch (e) { $('svError').textContent = e.message; } finally { $('svSave').disabled = false; }
};
$('svDialog').querySelector('form').onsubmit = e => { if (e.submitter?.value !== 'cancel') { e.preventDefault(); $('svSave').click(); } };
addEventListener('keydown', e => {
  if (S.picking || $('svDialog').open || e.ctrlKey || e.metaKey || e.altKey) return;
  const n = { 1: 1, 2: 10, 3: 60 }[e.key]; if (n) setSpeed(n);
  if (e.key === ' ' && !/BUTTON|INPUT/.test(document.activeElement.tagName)) { e.preventDefault(); $('play').click(); }
  if (e.key === 'Escape') toPicker();
});
const drag = $('drag');
drag.onpointerdown = e => { drag.setPointerCapture(e.pointerId); drag._p = [e.clientX, e.clientY]; };
drag.onpointermove = e => { if (!drag._p) return; const k = 1.5 / Math.max(500, innerHeight), l = world.look; l.yaw -= (e.clientX - drag._p[0]) * k; l.pitch = Math.max(-1, Math.min(1.3, l.pitch + (e.clientY - drag._p[1]) * k)); drag._p = [e.clientX, e.clientY]; };
drag.onpointerup = drag.onpointercancel = () => { drag._p = null; };
drag.ondblclick = () => { world.look.yaw = world.look.pitch = 0; };
addEventListener('hashchange', () => { if (S.picking) pick(S.trails.findIndex(t => '#' + t.id === location.hash), true); });

/* ---------- start ---------- */
try {
  world = new World($('gl'));
  const res = await fetch('data/index.json'); if (!res.ok) throw new Error('Trail list failed to load');
  const d = await res.json(); S.trails = d.trails; S.county = d.county;
  setSpeed(1); labels(); drawList(); source();
  new ResizeObserver(layout).observe($('stage')); layout();
  const i = S.trails.findIndex(t => '#' + t.id === location.hash);
  await pick(i < 0 ? S.trails.findIndex(t => t.id === 'lady-bird-johnson') : i, i >= 0);
  requestAnimationFrame(frame);
  const key = store.get('key', '') || GOOGLE_MAPS_KEY;
  $('svOpen').hidden = !STREET_VIEW;
  if (key && STREET_VIEW) enableSV(key).catch(e => svOff(e.message));
  if (/[?&]debug/.test(location.search)) window.sim = { S, world, seek, setSpeed };
} catch (e) { fail(/WebGL/i.test(e.message) ? 'This browser can’t draw 3D (WebGL is off).' : e.message); }
