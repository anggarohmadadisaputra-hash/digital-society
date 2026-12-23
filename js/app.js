/* Digital Society Index 2022–2025 — HTML/CSS/JS statis, tanpa PHP & database */
(() => {
'use strict';
const YEARS = [2022, 2023, 2024, 2025];
const METRICS = [
  { k: 'i', label: 'Indeks' }, { k: '0', label: 'Infrastruktur' },
  { k: '1', label: 'Keterampilan / Literasi' }, { k: '2', label: 'Pemberdayaan' }, { k: '3', label: 'Pekerjaan' }
];
const LOGOS = { komdigi: ['assets/logo-komdigi-h.png', 'Logo KOMDIGI – Kementerian Komunikasi dan Digital Republik Indonesia', 'KOMDIGI'], teknokrat: ['assets/logo-teknokrat.png', 'Logo Universitas Teknokrat Indonesia', 'UTI'] };
const $ = (s, r = document) => r.querySelector(s);
const el = (t, c, h) => { const e = document.createElement(t); if (c) e.className = c; if (h != null) e.innerHTML = h; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const fmt = (v, d = 2) => v == null ? '–' : v.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + fmt(Math.abs(v));

const S = { year: 2025, metric: 'i', level: 'nat', page: 'dash', prov: null, kab: null, scope: 'prov', rkq: '' };
let D = {};            // data
const geoCache = {};   // kab geojson per provinsi
let draw = null;       // state of map

/* ---------- logo (proporsi asli; fallback jika berkas belum ada) ---------- */
function mountLogos() {
  document.querySelectorAll('[data-logo]').forEach(b => {
    const [src, alt, ph] = LOGOS[b.dataset.logo]; const img = new Image(); img.alt = alt;
    img.onerror = () => { b.innerHTML = `<span class="logo-ph" role="img" aria-label="${alt}">${ph}</span>`; };
    img.src = src; b.appendChild(img);
    const l = new Image(); l.alt = alt; img.className = 'on-dark'; l.className = 'on-light';
    if (b.dataset.logo === 'komdigi') l.src = src.replace('.png', '-light.png');
    else { l.src = src; img.src = src.replace('.png', '-dark.png'); }
    b.appendChild(l);
  });
}

/* ---------- data helpers ---------- */
const val = (rec, y, m) => { const r = rec && rec.y[y]; if (!r) return null; return m === 'i' ? r.i : r.p[+m]; };
const natRec = () => ({ name: 'Indonesia', y: D.index.national });
const pillarName = (y, i) => { const n = D.index.meta[y].pillars[i]; return n.replace(' dan ', ' & '); };
const metricLabel = (m, y = S.year) => m === 'i' ? 'Indeks Masyarakat Digital' : 'Pilar ' + pillarName(y, +m);
function ranked(list, y, m) {
  return list.filter(x => val(x, y, m) != null).sort((a, b) => val(b, y, m) - val(a, y, m));
}
const rankOf = (list, rec, y, m) => { const r = ranked(list, y, m); const i = r.indexOf(rec); return i < 0 ? null : { n: i + 1, of: r.length }; };

async function load() {
  const j = u => fetch(u).then(r => { if (!r.ok) throw new Error(u + ' ' + r.status); return r.json(); });
  const [index, pgeo] = await Promise.all([j('data/index.json'), j('data/provinsi.geojson')]);
  const codes = pgeo.features.map(f => f.properties.kode);
  const kabs = await Promise.all(codes.map(c => j(`data/kab/${c}.json`)));
  D.index = index; D.pgeo = pgeo;
  D.provList = codes.map(c => Object.assign({ code: c }, index.prov[c]));
  D.prov = Object.fromEntries(D.provList.map(p => [p.code, p]));
  D.kabByProv = {}; D.kabAll = []; D.kabById = {};
  codes.forEach((c, i) => {
    D.kabByProv[c] = kabs[i].map(k => Object.assign(k, { prov: c, pname: D.prov[c].name }));
    D.kabByProv[c].forEach(k => { D.kabAll.push(k); D.kabById[k.id] = k; });
  });
}

/* ---------- projection & paths ---------- */
const RAD = Math.PI / 360;
const proj = ([lo, la]) => [lo * 100, -(180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + la * RAD)) * 100];
function geomToPath(g) {
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
  let d = '', x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const poly of polys) for (const ring of poly) {
    d += 'M';
    ring.forEach((pt, i) => {
      const [x, y] = proj(pt);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      d += (i ? 'L' : '') + x.toFixed(1) + ',' + y.toFixed(1);
    });
    d += 'Z';
  }
  return { d, bb: [x0, y0, x1, y1] };
}

/* ---------- color scale ---------- */
function color(t) {
  t = Math.max(0, Math.min(1, t)); const p = t * 4, i = Math.min(3, Math.floor(p)), f = p - i;
  return `color-mix(in srgb, var(--s${i + 1}) ${Math.round(f * 100)}%, var(--s${i}))`;
}

/* ---------- map ---------- */
const M = { svg: null, vb: [0, 0, 100, 100], anim: 0, paths: {}, kpaths: {}, bbProv: {}, bbKab: {}, world: null };
function initMap() {
  M.svg = $('#map');
  const gP = document.createElementNS('http://www.w3.org/2000/svg', 'g'); gP.id = 'gP';
  const gK = document.createElementNS('http://www.w3.org/2000/svg', 'g'); gK.id = 'gK';
  M.svg.append(gP, gK); M.gP = gP; M.gK = gK;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  D.pgeo.features.forEach(f => {
    const { d, bb } = geomToPath(f.geometry), c = f.properties.kode;
    M.bbProv[c] = bb; x0 = Math.min(x0, bb[0]); y0 = Math.min(y0, bb[1]); x1 = Math.max(x1, bb[2]); y1 = Math.max(y1, bb[3]);
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d); p.setAttribute('class', 'prov'); p.dataset.code = c;
    p.setAttribute('tabindex', '0'); p.setAttribute('role', 'button'); p.setAttribute('aria-label', 'Provinsi ' + D.prov[c].name);
    gP.appendChild(p); M.paths[c] = p;
  });
  M.world = [x0, y0, x1, y1];
  fitTo(M.world, false);
  new ResizeObserver(() => fitTo(null, false, true)).observe($('#mapwrap'));
  bindMapEvents();
  $('#mapmsg').classList.add('hide');
}
function setVB(vb) { M.vb = vb; M.svg.setAttribute('viewBox', vb.join(' ')); }
function targetVB(bb, pad = 0.08) {
  const r = $('#mapwrap').getBoundingClientRect(); const ar = (r.width || 1) / (r.height || 1);
  let w = (bb[2] - bb[0]) * (1 + pad * 2), h = (bb[3] - bb[1]) * (1 + pad * 2);
  if (w / h < ar) w = h * ar; else h = w / ar;
  const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
  return [cx - w / 2, cy - h / 2, w, h];
}
function fitTo(bb, animate = true, keep = false) {
  if (keep) { // resize: pertahankan pusat & lebar
    if (!$('#mapwrap').getBoundingClientRect().width || !M.home) return;
    setVB(targetVB(M.home)); return;
  }
  M.home = bb;
  const to = targetVB(bb);
  if (!animate) { setVB(to); return; }
  const from = M.vb.slice(), t0 = performance.now(), dur = 520; cancelAnimationFrame(M.anim);
  const step = now => {
    let t = Math.min(1, (now - t0) / dur); t = 1 - Math.pow(1 - t, 3);
    setVB(from.map((v, i) => v + (to[i] - v) * t));
    if (t < 1) M.anim = requestAnimationFrame(step);
  };
  M.anim = requestAnimationFrame(matchMedia('(prefers-reduced-motion:reduce)').matches ? () => setVB(to) : step);
}
function zoomBy(f, cx, cy) {
  const [x, y, w, h] = M.vb; const px = cx == null ? x + w / 2 : cx, py = cy == null ? y + h / 2 : cy;
  const nw = Math.max(w * f, 60), nh = nw * h / w;
  const k = nw / w; setVB([px - (px - x) * k, py - (py - y) * k, nw, nh]);
}
function bindMapEvents() {
  const wrap = $('#mapwrap'), tip = $('#tip'); let down = null, moved = false;
  const toWorld = (cx, cy) => { const r = wrap.getBoundingClientRect(), [x, y, w, h] = M.vb; return [x + (cx - r.left) / r.width * w, y + (cy - r.top) / r.height * h]; };
  M.svg.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, vb: M.vb.slice() }; moved = false; cancelAnimationFrame(M.anim); });
  window.addEventListener('pointermove', e => {
    if (!down) return;
    const dx = e.clientX - down.x, dy = e.clientY - down.y;
    if (!moved && Math.hypot(dx, dy) > 5) { moved = true; M.svg.classList.add('drag'); tip.hidden = true; }
    if (moved) { const r = wrap.getBoundingClientRect(), [x, y, w, h] = down.vb; setVB([x - dx / r.width * w, y - dy / r.height * h, w, h]); }
  });
  window.addEventListener('pointerup', () => { down = null; M.svg.classList.remove('drag'); setTimeout(() => moved = false, 0); });
  wrap.addEventListener('wheel', e => { e.preventDefault(); const [wx, wy] = toWorld(e.clientX, e.clientY); zoomBy(e.deltaY > 0 ? 1.18 : 1 / 1.18, wx, wy); }, { passive: false });
  $('#zin').onclick = () => zoomBy(1 / 1.4); $('#zout').onclick = () => zoomBy(1.4);
  $('#zreset').onclick = () => fitTo(M.home);
  // pinch zoom (2 jari)
  const pts = new Map(); let pd = 0;
  M.svg.addEventListener('pointerdown', e => pts.set(e.pointerId, [e.clientX, e.clientY]));
  M.svg.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pd) { const [wx, wy] = toWorld((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); zoomBy(pd / d, wx, wy); } pd = d; down = null; }
  });
  const up = e => { pts.delete(e.pointerId); if (pts.size < 2) pd = 0; };
  M.svg.addEventListener('pointerup', up); M.svg.addEventListener('pointercancel', up);

  const target = e => e.target.closest && e.target.closest('path');
  M.svg.addEventListener('click', e => {
    if (moved) return; const p = target(e); if (!p) return;
    if (p.classList.contains('kab')) go('kab', p.dataset.prov, p.dataset.id); else go('prov', p.dataset.code);
  });
  M.svg.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && target(e)) { e.preventDefault(); target(e).dispatchEvent(new MouseEvent('click', { bubbles: true })); } });
  M.svg.addEventListener('pointermove', e => {
    if (down && moved) return; const p = target(e);
    if (!p) { tip.hidden = true; return; }
    showTip(p, e.clientX, e.clientY);
  });
  M.svg.addEventListener('pointerleave', () => tip.hidden = true);
  M.svg.addEventListener('focusin', e => { const p = target(e); if (p) { const r = p.getBoundingClientRect(), w = wrap.getBoundingClientRect(); showTip(p, r.left + r.width / 2, r.top + r.height / 2); } });
  M.svg.addEventListener('focusout', () => tip.hidden = true);
}
function showTip(p, cx, cy) {
  const tip = $('#tip'), wrap = $('#mapwrap').getBoundingClientRect(); let rec, name, rk, sub;
  if (p.classList.contains('kab')) {
    rec = D.kabById[p.dataset.id]; name = rec.n; rk = rankOf(D.kabByProv[rec.prov], rec, S.year, S.metric); sub = rk && `Peringkat ${rk.n} dari ${rk.of} di ${D.prov[rec.prov].name}`;
  } else {
    rec = D.prov[p.dataset.code]; name = rec.name; rk = rankOf(D.provList, rec, S.year, S.metric); sub = rk && `Peringkat ${rk.n} dari ${rk.of} provinsi`;
  }
  const v = val(rec, S.year, S.metric);
  tip.innerHTML = `<b>${esc(name)}</b><span class="tv">${v == null ? 'Data tidak tersedia' : fmt(v)}</span><span class="tm">${esc(metricLabel(S.metric))} · ${S.year}</span>${sub ? `<br><span class="tm">${esc(sub)}</span>` : ''}${p.classList.contains('prov') && S.level === 'nat' ? '<br><span class="tm">Klik untuk detail</span>' : ''}`;
  tip.hidden = false;
  let x = cx - wrap.left + 14, y = cy - wrap.top + 14; const tw = tip.offsetWidth, th = tip.offsetHeight;
  if (x + tw > wrap.width - 6) x = cx - wrap.left - tw - 14; if (y + th > wrap.height - 6) y = cy - wrap.top - th - 14;
  tip.style.left = Math.max(6, x) + 'px'; tip.style.top = Math.max(6, y) + 'px';
}

async function loadKabGeo(c) {
  if (!geoCache[c]) {
    geoCache[c] = fetch(`data/kab/${c}.geojson`).then(r => r.json()).then(g => g.features.map(f => ({ id: f.properties.id, nama: f.properties.nama, ...geomToPath(f.geometry) })));
  }
  return geoCache[c];
}
async function drawKab(c) {
  const token = ++M.tok; M.gK.textContent = ''; M.kpaths = {};
  if (!c) return;
  const feats = await loadKabGeo(c); if (token !== M.tok) return;
  feats.forEach(f => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', f.d); p.setAttribute('class', 'kab'); p.dataset.id = f.id; p.dataset.prov = c;
    p.setAttribute('tabindex', '0'); p.setAttribute('role', 'button'); p.setAttribute('aria-label', f.nama);
    M.gK.appendChild(p); M.kpaths[f.id] = p; M.bbKab[f.id] = f.bb;
  });
  colorize();
}
M.tok = 0;

function colorize() {
  // provinsi
  const vals = D.provList.map(p => val(p, S.year, S.metric)).filter(v => v != null);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  D.provList.forEach(p => {
    const v = val(p, S.year, S.metric), el = M.paths[p.code];
    el.classList.toggle('nodata', v == null); el.style.fill = v == null ? '' : color((v - lo) / (hi - lo || 1));
    el.classList.toggle('on', p.code === S.prov);
  });
  M.svg.classList.toggle('focus', S.level !== 'nat');
  let legend = { lo, hi, label: `skala antar-provinsi · ${S.year}` };
  if (S.level !== 'nat') {
    const ks = D.kabByProv[S.prov], kv = ks.map(k => val(k, S.year, S.metric)).filter(v => v != null);
    const klo = Math.min(...kv), khi = Math.max(...kv);
    ks.forEach(k => {
      const p = M.kpaths[k.id]; if (!p) return; const v = val(k, S.year, S.metric);
      p.classList.toggle('nodata', v == null); p.style.fill = v == null ? '' : color((v - klo) / (khi - klo || 1));
      p.classList.toggle('sel', k.id === S.kab);
    });
    legend = { lo: klo, hi: khi, label: `skala antar kab/kota di ${D.prov[S.prov].name} · ${S.year}` };
  }
  $('#legend').innerHTML = `<span>${fmt(legend.lo, 1)}</span><span class="bar" aria-hidden="true"></span><span>${fmt(legend.hi, 1)}</span><span>${esc(legend.label)}</span><span class="nd"><i></i>Tidak ada data</span>`;
}
function focusMap() {
  if (S.level === 'nat') { fitTo(M.world); return; }
  if (S.level === 'prov') { fitTo(M.bbProv[S.prov], true); return; }
  fitTo(M.bbProv[S.prov]);
}

/* ---------- filter peta ---------- */
const isleOf = c => { const v = $('#f-isle').value; return !v || v.split(',').some(p => c.startsWith(p)); };
function applyFilter() {
  const min = +$('#f-min').value; $('#f-out').value = min;
  const hide = (rec, code) => !isleOf(code) || (min > 0 && !(val(rec, S.year, S.metric) >= min));
  D.provList.forEach(p => M.paths[p.code].classList.toggle('dim', S.level === 'nat' && hide(p, p.code)));
  Object.entries(M.kpaths).forEach(([id, el]) => el.classList.toggle('dim', hide(D.kabById[id], D.kabById[id].prov)));
}
function fitIsle() {
  const b = Object.keys(M.bbProv).filter(isleOf).map(c => M.bbProv[c]);
  fitTo([0, 1, 2, 3].map(i => (i < 2 ? Math.min : Math.max)(...b.map(x => x[i]))));
}
function initFilter() {
  $('#f-isle').onchange = () => { if (S.level !== 'nat') go('nat'); applyFilter(); setTimeout(fitIsle, 30); };
  $('#f-min').oninput = applyFilter;
  $('#f-clear').onclick = () => { $('#f-isle').value = ''; $('#f-min').value = 0; applyFilter(); focusMap(); };
}

/* ---------- routing ---------- */
function go(level, prov, kab) {
  const q = `?y=${S.year}&m=${S.metric}&p=${S.page}`;
  location.hash = level === 'nat' ? '#/' + q : level === 'prov' ? `#/prov/${prov}${q}` : `#/kab/${prov}/${kab}${q}`;
}
const PAGES = ['dash', 'statistik', 'ranking', 'indikator', 'tentang'];
function showPage() {
  document.querySelectorAll('[data-page]').forEach(e => e.hidden = e.dataset.page !== S.page);
  $('#filterbar').hidden = S.page === 'tentang';
  document.querySelectorAll('[data-nav]').forEach(a => { const on = a.dataset.nav === S.page; a.classList.toggle('active', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
}
function openPage(p) { S.page = p; reroute(); }
function parseHash() {
  const [path, qs] = location.hash.replace(/^#/, '').split('?'); const seg = path.split('/').filter(Boolean);
  const q = new URLSearchParams(qs || ''); const y = +q.get('y'), m = q.get('m');
  if (YEARS.includes(y)) S.year = y; if (METRICS.some(x => x.k === m)) S.metric = m;
  S.level = 'nat'; S.prov = null; S.kab = null;
  S.page = PAGES.includes(q.get('p')) ? q.get('p') : 'dash';
  if (seg[0] === 'prov' && D.prov[seg[1]]) { S.level = 'prov'; S.prov = seg[1]; }
  else if (seg[0] === 'kab' && D.kabById[seg[2]]) { S.level = 'kab'; S.prov = seg[1]; S.kab = seg[2]; }
}
async function onRoute(first) {
  const prevProv = S.prov, prevLevel = S.level, prevPage = S.page; parseHash(); showPage();
  if (S.page !== prevPage) window.scrollTo({ top: 0, behavior: 'instant' });
  renderControls();
  if (S.prov !== prevProv || first) await drawKab(S.level === 'nat' ? null : S.prov);
  colorize(); renderCrumbs(); renderKPIs(); renderDetail(); renderRanking(); renderIndicators();
  if (first || S.prov !== prevProv || S.level !== prevLevel || S.level === 'kab' || (S.page === 'dash' && prevPage !== 'dash')) focusMap();
  applyFilter();
  document.dispatchEvent(new CustomEvent('dsi:render', { detail: { S, D, YEARS, val, ranked, fmt, sgn, esc, go, nameOf, cur: curRec, nat: natRec, pillar: pillarName, scope: () => S.prov ? D.kabByProv[S.prov] : D.kabAll } }));
  document.title = `${S.level === 'nat' ? 'Indonesia' : curRec().name || curRec().n} – Digital Society Index ${S.year} | KOMDIGI`;
}
const curRec = () => S.level === 'nat' ? natRec() : S.level === 'prov' ? D.prov[S.prov] : D.kabById[S.kab];
const nameOf = r => r.name || r.n;

/* ---------- controls ---------- */
function renderControls() {
  const yb = $('#years'); yb.innerHTML = '';
  YEARS.forEach(y => { const b = el('button', '', y); b.setAttribute('aria-pressed', y === S.year); b.onclick = () => { S.year = y; reroute(); }; yb.appendChild(b); });
  const mb = $('#metrics'); mb.innerHTML = '';
  METRICS.forEach(m => { const b = el('button', '', m.k === '1' ? (S.year === 2025 ? 'Literasi Digital' : 'Keterampilan Digital') : m.label); b.setAttribute('aria-pressed', m.k === S.metric); b.onclick = () => { S.metric = m.k; reroute(); }; mb.appendChild(b); });
}
function reroute() { go(S.level, S.prov, S.kab); if (!location.hash) onRoute(); }
function renderCrumbs() {
  const c = $('#crumbs'); c.innerHTML = ''; const parts = [['Indonesia', () => go('nat')]];
  if (S.level !== 'nat') parts.push([D.prov[S.prov].name, () => go('prov', S.prov)]);
  if (S.level === 'kab') parts.push([D.kabById[S.kab].n]);
  parts.forEach(([t, f], i) => {
    if (i) c.appendChild(el('span', 'sep', '›'));
    if (i === parts.length - 1) c.appendChild(el('span', 'cur', esc(t)));
    else { const b = el('button', '', esc(t)); b.onclick = f; c.appendChild(b); }
  });
}

/* ---------- KPI ---------- */
function chain() {
  if (S.level === 'nat') return [natRec()];
  if (S.level === 'prov') return [D.prov[S.prov], natRec()];
  return [D.kabById[S.kab], D.prov[S.prov], natRec()];
}
function renderKPIs() {
  const r = curRec(), v = val(r, S.year, 'i'), prev = S.year > 2022 ? val(r, S.year - 1, 'i') : null;
  const k = []; const nat = natRec();
  const label = S.level === 'nat' ? 'Indeks nasional' : 'Indeks ' + nameOf(r);
  k.push(`<div class="kpi"><div class="l">${esc(label)} ${S.year}</div><div class="v">${v == null ? '–' : fmt(v)}</div><div class="d">${v == null ? 'Tidak tersedia pada data sumber' : 'Skala 0–100'}</div></div>`);
  const dlt = v != null && prev != null ? v - prev : null;
  k.push(`<div class="kpi"><div class="l">Perubahan vs ${S.year - 1}</div><div class="v">${S.year === 2022 ? '–' : dlt == null ? '–' : sgn(dlt)}</div><div class="d">${S.year === 2022 ? 'Tahun dasar data' : dlt == null ? 'Data pembanding tidak ada' : `${fmt(prev)} → ${fmt(v)}`}</div></div>`);
  if (S.level === 'nat') {
    const rk = ranked(D.provList, S.year, 'i'), top = rk[0];
    k.push(`<div class="kpi"><div class="l">Provinsi tertinggi</div><div class="v txt">${esc(top.name)}</div><div class="d">Indeks ${fmt(val(top, S.year, 'i'))} · terendah: ${esc(rk[rk.length - 1].name)} (${fmt(val(rk[rk.length - 1], S.year, 'i'))})</div></div>`);
    k.push(`<div class="kpi"><div class="l">Cakupan data</div><div class="v txt">${rk.length} Provinsi</div><div class="d">${D.kabAll.length} kab/kota · 4 tahun (2022–2025)</div></div>`);
  } else if (S.level === 'prov') {
    const rk = rankOf(D.provList, r, S.year, 'i'), df = v != null ? v - val(nat, S.year, 'i') : null;
    k.push(`<div class="kpi"><div class="l">Peringkat nasional</div><div class="v">${rk ? rk.n : '–'}<span class="muted" style="font-size:16px;font-weight:600"> / ${rk ? rk.of : '–'}</span></div><div class="d">${df == null ? 'Tidak tersedia' : `${sgn(df)} dibanding nasional`}</div></div>`);
    k.push(`<div class="kpi"><div class="l">Cakupan data</div><div class="v txt">${D.kabByProv[S.prov].length} Kab/Kota</div><div class="d">Klik peta atau ranking untuk detail</div></div>`);
  } else {
    const p = D.prov[S.prov], rkp = rankOf(D.kabByProv[S.prov], r, S.year, 'i'), rkn = rankOf(D.kabAll, r, S.year, 'i');
    k.push(`<div class="kpi"><div class="l">Peringkat di ${esc(p.name)}</div><div class="v">${rkp ? rkp.n : '–'}<span class="muted" style="font-size:16px;font-weight:600"> / ${rkp ? rkp.of : '–'}</span></div><div class="d">${val(p, S.year, 'i') != null && v != null ? `${sgn(v - val(p, S.year, 'i'))} dibanding provinsi` : 'Tidak tersedia'}</div></div>`);
    k.push(`<div class="kpi"><div class="l">Peringkat nasional</div><div class="v">${rkn ? rkn.n : '–'}<span class="muted" style="font-size:16px;font-weight:600"> / ${rkn ? rkn.of : '–'}</span></div><div class="d">Di antara seluruh kab/kota</div></div>`);
  }
  $('#kpis').innerHTML = k.join('');
}

/* ---------- detail ---------- */
function trendChart(series) {
  const W = 360, H = 210, L = 42, R = 18, T = 26, B = 30;
  const all = series.flatMap(s => YEARS.map(y => val(s.rec, y, S.metric))).filter(v => v != null);
  if (!all.length) return '<div class="nodata-box">Data tren tidak tersedia.</div>';
  let lo = Math.floor(Math.min(...all) - 2), hi = Math.ceil(Math.max(...all) + 2); const step = (hi - lo) > 30 ? 10 : 5; lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = i => L + i * (W - L - R) / (YEARS.length - 1), Y = v => T + (hi - v) / (hi - lo) * (H - T - B);
  let g = '';
  for (let t = lo; t <= hi; t += step) g += `<line class="grid" x1="${L}" x2="${W - R}" y1="${Y(t)}" y2="${Y(t)}"/><text x="${L - 6}" y="${Y(t) + 4}" text-anchor="end">${t}</text>`;
  YEARS.forEach((y, i) => g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="${y === S.year ? 'yr-on' : ''}">${y}</text>`);
  const sty = [{ c: 'var(--blue)', w: 3 }, { c: 'var(--text)', w: 2 }, { c: 'var(--muted)', w: 2, dash: '5 4' }];
  series.forEach((s, si) => {
    const st = sty[si]; let d = '', pen = false;
    YEARS.forEach((y, i) => { const v = val(s.rec, y, S.metric); if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i)},${Y(v)}`; pen = true; });
    g += `<path d="${d}" fill="none" stroke="${st.c}" stroke-width="${st.w}" ${st.dash ? `stroke-dasharray="${st.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
    YEARS.forEach((y, i) => {
      const v = val(s.rec, y, S.metric); if (v == null) return;
      g += `<circle class="pt" data-y="${y}" cx="${X(i)}" cy="${Y(v)}" r="${y === S.year ? 6 : 4}" fill="${y === S.year ? st.c : 'var(--surface)'}" stroke="${st.c}" stroke-width="2"><title>${esc(s.name)} ${y}: ${fmt(v)}</title></circle>`;
      if (si === 0) g += `<text class="vl" x="${X(i)}" y="${Y(v) - 11}" text-anchor="middle">${fmt(v)}</text>`;
    });
  });
  const missing = YEARS.filter(y => val(series[0].rec, y, S.metric) == null);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Tren ${esc(metricLabel(S.metric))} ${esc(series[0].name)} 2022 sampai 2025">${g}</svg>
  <div class="key">${series.map((s, i) => `<span><i style="border-color:${sty[i].c};${sty[i].dash ? 'border-top-style:dashed' : ''}"></i>${esc(s.name)}</span>`).join('')}</div>
  ${missing.length ? `<p class="legend-line">Data ${esc(series[0].name)} tidak tersedia pada ${missing.join(', ')}.</p>` : ''}`;
}
function barRows(rec, parent, items, y) {
  return `<div class="bars">${items.map(it => {
    const v = it.v, pv = it.pv;
    return `<div class="bar-row"><div class="top-line"><span>${esc(it.label)}</span><span class="num">${fmt(v)}</span></div>
      <div class="track" role="img" aria-label="${esc(it.label)} ${fmt(v)}${pv != null ? ', ' + esc(parent.label) + ' ' + fmt(pv) : ''}">${v != null ? `<div class="fill" style="width:${Math.min(100, v)}%"></div>` : ''}${pv != null ? `<div class="mark" style="left:calc(${Math.min(100, pv)}% - 1px)"></div>` : ''}</div>
      ${pv != null && v != null ? `<div class="cmp">${esc(parent.label)} ${fmt(pv)} · selisih ${sgn(v - pv)}</div>` : ''}</div>`;
  }).join('')}</div>`;
}
function renderDetail() {
  const r = curRec(), ch = chain(), par = ch[1];
  const type = S.level === 'nat' ? 'Nasional' : S.level === 'prov' ? 'Provinsi' : /^Kota/.test(r.n) ? 'Kota' : 'Kabupaten';
  const back = S.level === 'kab' ? `<button class="btn" id="up">↑ ${esc(D.prov[S.prov].name)}</button>` : S.level === 'prov' ? '<button class="btn" id="up">↑ Indonesia</button>' : '';
  const vNow = val(r, S.year, 'i');
  const series = ch.map(x => ({ name: nameOf(x), rec: x }));
  const parentLabel = par ? nameOf(par) : '';
  const pills = [0, 1, 2, 3].map(i => ({ label: pillarName(S.year, i), v: val(r, S.year, String(i)), pv: par ? val(par, S.year, String(i)) : null }));
  $('#detail').innerHTML = `
    <div class="d-head"><div><span class="tag">${type}</span><h2>${esc(nameOf(r))}</h2></div>${back}</div>
    ${vNow == null && S.level !== 'nat' ? `<div class="nodata-box">Data ${esc(nameOf(r))} untuk ${S.year} tidak tersedia pada berkas sumber. Pilih tahun lain.</div>` : ''}
    <div class="sec"><h3>Tren ${esc(S.metric === 'i' ? 'indeks' : 'pilar')} 2022–2025</h3>${trendChart(series)}</div>
    ${vNow != null || S.level === 'nat' ? `<div class="sec"><h3>Pilar ${S.year}</h3>${barRows(r, { label: parentLabel }, pills, S.year)}
    ${par ? `<p class="legend-line"><i></i>Penanda tegak = ${esc(parentLabel)}</p>` : ''}</div>` : ''}
    ${S.level === 'prov' ? `<div class="sec"><button class="btn" id="toRank">Lihat ${D.kabByProv[S.prov].length} kab/kota</button></div>` : ''}`;
  const up = $('#up'); if (up) up.onclick = () => S.level === 'kab' ? go('prov', S.prov) : go('nat');
  const tr = $('#toRank'); if (tr) tr.onclick = () => openPage('ranking');
  $('#detail').querySelectorAll('.pt').forEach(c => c.onclick = () => { S.year = +c.dataset.y; reroute(); });
}

/* ---------- ranking ---------- */
function renderRanking() {
  const scopeBox = $('#rank-scope'); let list, title, sub, own = null, clickFn;
  const m = S.metric, y = S.year, ml = metricLabel(m);
  if (S.level === 'nat') {
    scopeBox.hidden = false; scopeBox.innerHTML = '';
    [['prov', 'Provinsi'], ['kab', 'Kab/Kota']].forEach(([k, t]) => { const b = el('button', '', t); b.setAttribute('aria-pressed', S.scope === k); b.onclick = () => { S.scope = k; renderRanking(); }; scopeBox.appendChild(b); });
    list = S.scope === 'prov' ? D.provList : D.kabAll;
    title = S.scope === 'prov' ? 'Ranking provinsi' : 'Ranking kabupaten/kota nasional';
  } else {
    scopeBox.hidden = true; list = D.kabByProv[S.prov]; title = `Ranking kab/kota di ${D.prov[S.prov].name}`; own = S.kab && D.kabById[S.kab];
  }
  $('#rank-title').textContent = title;
  $('#rank-sub').textContent = `${ml} · ${y}. Klik baris untuk membuka detail daerah.`;
  const rk = ranked(list, y, m), nod = list.filter(x => val(x, y, m) == null);
  const box = $('#ranklist'), isK = x => x.id != null;
  const q = S.rkq.trim().toLowerCase();
  box.innerHTML = `<input class="rk-search" id="rkq" type="search" placeholder="Filter nama daerah…" value="${esc(S.rkq)}" aria-label="Filter ranking">`;
  const wrap = el('div'); box.appendChild(wrap);
  const mk = (x, i, nv) => {
    const v = val(x, y, m), b = el('button', 'rk' + (x === own ? ' me' : ''));
    b.innerHTML = `<span class="n">${nv ? '–' : i + 1}</span><span class="nm">${esc(nameOf(x))}${isK(x) && S.level === 'nat' ? `<small>${esc(x.pname)}</small>` : ''}</span><span class="mini"><i style="width:${v == null ? 0 : Math.min(100, v)}%"></i></span><span class="vv">${nv ? 'n/a' : fmt(v)}</span>`;
    b.onclick = () => { S.page = 'dash'; isK(x) ? go('kab', x.prov, x.id) : go('prov', x.code); };
    return b;
  };
  const draw = () => {
    wrap.innerHTML = ''; const qq = $('#rkq').value.trim().toLowerCase(); let n = 0;
    rk.forEach((x, i) => { if (!qq || nameOf(x).toLowerCase().includes(qq) || (x.pname || '').toLowerCase().includes(qq)) { wrap.appendChild(mk(x, i, false)); n++; } });
    nod.forEach(x => { if (!qq || nameOf(x).toLowerCase().includes(qq)) { wrap.appendChild(mk(x, 0, true)); n++; } });
    if (!n) wrap.appendChild(el('p', 'muted small', 'Tidak ada daerah yang cocok.'));
  };
  draw(); $('#rkq').oninput = e => { S.rkq = e.target.value; draw(); };
  const me = box.querySelector('.rk.me'); if (me) { const bx = $('#ranklist'); bx.scrollTop = me.offsetTop - bx.clientHeight / 2 + 20; }
}

/* ---------- indikator subpilar ---------- */
function renderIndicators() {
  const r = curRec(), y = S.year, par = chain()[1], subs = D.index.meta[y].subs;
  const parN = par ? nameOf(par) : null;
  $('#ind-sub').textContent = `${nameOf(r)} · ${y}${parN ? ` · penanda tegak = ${parN}` : ''}`;
  const rec = r.y[y];
  if (!rec) { $('#indlist').innerHTML = `<div class="nodata-box">Data subpilar ${esc(nameOf(r))} tahun ${y} tidak tersedia pada berkas sumber.</div>`; return; }
  let h = '', cur = null; let items = [];
  const flush = () => { if (items.length) { h += `<div class="group-h">${esc(cur.replace(' dan ', ' & '))}</div>` + barRows(r, { label: parN }, items, y); items = []; } };
  subs.forEach(([name, pillar], i) => {
    if (pillar !== cur) { flush(); cur = pillar; }
    items.push({ label: name, v: rec.s[i], pv: par && par.y[y] ? par.y[y].s[i] : null });
  });
  flush(); $('#indlist').innerHTML = h;
}

/* ---------- pencarian ---------- */
function initSearch() {
  const q = $('#q'), res = $('#qres');
  const run = () => {
    const t = q.value.trim().toLowerCase(); res.innerHTML = '';
    if (t.length < 2) { res.hidden = true; return; }
    const hits = [...D.provList.filter(p => p.name.toLowerCase().includes(t)).map(p => ({ n: p.name, s: 'Provinsi', f: () => go('prov', p.code) })),
      ...D.kabAll.filter(k => k.n.toLowerCase().includes(t)).map(k => ({ n: k.n, s: k.pname, f: () => go('kab', k.prov, k.id) }))].slice(0, 9);
    hits.forEach(h => { const li = el('li'), b = el('button', '', `<span>${esc(h.n)}</span><small>${esc(h.s)}</small>`); b.onclick = () => { S.page = 'dash'; h.f(); q.value = ''; res.hidden = true; }; li.appendChild(b); res.appendChild(li); });
    if (!hits.length) res.appendChild(el('li', 'muted small', '<span style="padding:9px 10px;display:block">Tidak ditemukan</span>'));
    res.hidden = false;
  };
  q.addEventListener('input', run);
  q.addEventListener('keydown', e => { if (e.key === 'Escape') { res.hidden = true; q.blur(); } if (e.key === 'Enter') { const b = res.querySelector('button'); if (b) b.click(); } });
  document.addEventListener('click', e => { if (!e.target.closest('.search')) res.hidden = true; });
}
function initNav() {
  document.querySelectorAll('[data-nav]').forEach(a => a.onclick = e => { e.preventDefault(); openPage(a.dataset.nav); });
}

/* ---------- start ---------- */
(async function start() {
  mountLogos();
  if (location.protocol === 'file:') {
    $('#mapmsg').innerHTML = 'Buka lewat server web (mis. <code>python3 -m http.server</code> di folder ini), karena browser memblokir pemuatan data dari file://.';
    return;
  }
  try { await load(); } catch (e) { $('#mapmsg').textContent = 'Gagal memuat data: ' + e.message; return; }
  initMap(); initFilter(); initSearch(); initNav();
  window.addEventListener('hashchange', () => onRoute(false));
  await onRoute(true);
})();
})();
