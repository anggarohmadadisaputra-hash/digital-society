/* 10 visualisasi statistik — seluruhnya dihitung dari data/ (tanpa angka contoh) */
(() => {
'use strict';
const $ = s => document.querySelector(s);
let C = null, pick = { x: '0', y: '1' }, off = new Set();
const PC = ['var(--c1)', 'var(--c2)', 'var(--c3)', 'var(--c4)', 'var(--c5)'];
const TITLES = [
  ['trend', 'Tren indeks dan pilar', 1], ['radar', 'Profil pilar dibanding nasional'],
  ['top', '10 provinsi tertinggi'], ['low', '10 provinsi terendah'],
  ['hist', 'Sebaran nilai kabupaten/kota'], ['donut', 'Posisi kab/kota terhadap nasional'],
  ['scatter', 'Hubungan antar pilar (kab/kota)'], ['delta', 'Perubahan provinsi dari tahun sebelumnya', 1],
  ['range', 'Kesenjangan kab/kota per provinsi', 1], ['heat', 'Matriks provinsi dan pilar', 1]
];
const txt = (x, y, t, a = 'start', c = '') => `<text x="${x}" y="${y}" text-anchor="${a}" class="${c}">${t}</text>`;
const mark = (tip, go) => `data-tip="${C.esc(tip)}"${go ? ` data-go="${go}" tabindex="0" role="button" aria-label="${C.esc(tip)}"` : ''}`;
const svg = (w, h, g, label) => `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="group" aria-label="${C.esc(label)}">${g}</svg>`;
const empty = '<p class="nodata-box">Data tidak tersedia untuk pilihan ini.</p>';
const mean = a => a.reduce((s, v) => s + v, 0) / a.length;
const med = a => { const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const goP = p => 'prov|' + p.code, goK = k => `kab|${k.prov}|${k.id}`;

function axisX(w, h, L, R, max) {
  let g = '';
  for (let i = 0; i <= 4; i++) { const x = L + (w - L - R) * i / 4; g += `<line class="grid" x1="${x}" x2="${x}" y1="0" y2="${h - 18}"/>` + txt(x, h - 4, C.fmt(max * i / 4, 0), 'middle'); }
  return g;
}
function hbars(w, list) {
  if (!list.length) return empty;
  const L = Math.min(170, w * .4), R = 46, h = list.length * 26 + 20, max = 100;
  let g = axisX(w, h, L, R, max);
  list.forEach((p, i) => {
    const v = C.val(p, C.S.year, C.S.metric), y = i * 26, n = p.name.length > 22 ? p.name.slice(0, 21) + '…' : p.name;
    g += txt(L - 8, y + 16, C.esc(n), 'end') + `<rect class="m" x="${L}" y="${y + 5}" width="${(w - L - R) * v / max}" height="15" rx="3" fill="var(--c1)" ${mark(`${p.name}: ${C.fmt(v)}`, goP(p))}/>` + txt(L + (w - L - R) * v / max + 6, y + 17, C.fmt(v), 'start', 'b');
  });
  return svg(w, h, g, 'Grafik batang provinsi');
}
const R = {
  trend(w) {
    const rec = C.cur(), names = ['Indeks', 'Infrastruktur', 'Keterampilan / Literasi', 'Pemberdayaan', 'Pekerjaan'], keys = ['i', '0', '1', '2', '3'];
    const h = 260, L = 34, Rr = 14, X = i => L + i * (w - L - Rr) / 3, Y = v => 10 + (100 - v) / 100 * (h - 36);
    let g = '';
    for (let t = 0; t <= 100; t += 20) g += `<line class="grid" x1="${L}" x2="${w - Rr}" y1="${Y(t)}" y2="${Y(t)}"/>` + txt(L - 6, Y(t) + 4, t, 'end');
    C.YEARS.forEach((y, i) => g += txt(X(i), h - 6, y, i === 3 ? 'end' : 'middle', y === C.S.year ? 'b' : ''));
    keys.forEach((k, s) => {
      if (off.has(k)) return;
      let d = '', pen = false, pts = '';
      C.YEARS.forEach((y, i) => { const v = C.val(rec, y, k); if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(i)},${Y(v)}`; pen = true; pts += `<circle class="m" cx="${X(i)}" cy="${Y(v)}" r="5" fill="${PC[s]}" ${mark(`${names[s]} ${y}: ${C.fmt(v)}`)}/>`; });
      g += `<path d="${d}" fill="none" stroke="${PC[s]}" stroke-width="${s ? 2 : 3.5}"/>` + pts;
    });
    return `<div class="key">${names.map((n, s) => `<button data-series="${keys[s]}" aria-pressed="${!off.has(keys[s])}"><i style="background:${PC[s]}"></i>${n}</button>`).join('')}</div>` + svg(w, h, g, 'Tren ' + C.nameOf(rec));
  },
  radar(w) {
    const rec = C.cur(), nat = C.nat(), y = C.S.year, h = 290, cx = w / 2, cy = 145, r = Math.min(95, w / 2 - 80);
    const pt = (i, v) => { const a = -Math.PI / 2 + i * Math.PI / 2; return [cx + Math.cos(a) * r * v / 100, cy + Math.sin(a) * r * v / 100]; };
    const short = ['Infrastruktur', y === 2025 ? 'Literasi' : 'Keterampilan', 'Pemberdayaan', 'Pekerjaan'];
    let g = [25, 50, 75, 100].map(t => `<polygon class="grid" fill="none" points="${[0, 1, 2, 3].map(i => pt(i, t)).join(' ')}"/>`).join('');
    short.forEach((n, i) => { const [x, yy] = pt(i, 112); g += txt(x, yy + 4, n, ['middle', 'start', 'middle', 'end'][i]); });
    (C.S.level === 'nat' ? [[rec, 'var(--c1)']] : [[nat, 'var(--c2)'], [rec, 'var(--c1)']]).forEach(([x, c]) => {
      const vs = [0, 1, 2, 3].map(i => C.val(x, y, String(i))); if (vs.some(v => v == null)) return;
      g += `<polygon points="${vs.map((v, i) => pt(i, v)).join(' ')}" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="2"/>`;
      vs.forEach((v, i) => { const [px, py] = pt(i, v); g += `<circle class="m" cx="${px}" cy="${py}" r="5" fill="${c}" ${mark(`${C.nameOf(x)} · ${short[i]}: ${C.fmt(v)}`)}/>`; });
    });
    return C.val(rec, y, 'i') == null ? empty : `<p class="note"><i style="background:var(--c1)"></i>${C.esc(C.nameOf(rec))} ${C.S.level === 'nat' ? '' : '<i style="background:var(--c2)"></i>Indonesia'}</p>` + svg(w, h, g, 'Radar pilar');
  },
  top: w => hbars(w, C.ranked(C.D.provList, C.S.year, C.S.metric).slice(0, 10)),
  low: w => hbars(w, C.ranked(C.D.provList, C.S.year, C.S.metric).slice(-10).reverse()),
  hist(w) {
    const list = C.scope().filter(k => C.val(k, C.S.year, C.S.metric) != null);
    if (!list.length) return empty;
    const b = Array(20).fill(0); list.forEach(k => b[Math.min(19, Math.floor(C.val(k, C.S.year, C.S.metric) / 5))]++);
    const h = 240, L = 30, max = Math.max(...b), bw = (w - L - 8) / 20;
    let g = txt(L - 6, 14, max, 'end') + txt(L - 6, h - 24, 0, 'end');
    b.forEach((n, i) => { const bh = (h - 36) * n / max; g += `<rect class="m" x="${L + i * bw + 1}" y="${h - 24 - bh}" width="${bw - 2}" height="${bh}" fill="var(--c1)" ${mark(`Nilai ${i * 5}–${i * 5 + 5}: ${n} kab/kota`)}/>`; });
    [0, 25, 50, 75, 100].forEach(t => g += txt(L + t / 5 * bw, h - 6, t, t === 100 ? 'end' : 'middle'));
    return `<p class="note">${list.length} kab/kota · rata-rata ${C.fmt(mean(list.map(k => C.val(k, C.S.year, C.S.metric))))}</p>` + svg(w, h, g, 'Histogram');
  },
  donut(w) {
    const n = C.val(C.nat(), C.S.year, C.S.metric), all = C.scope(), v = all.map(k => C.val(k, C.S.year, C.S.metric)), have = v.filter(x => x != null);
    if (!have.length || n == null) return empty;
    const parts = [['Di atas nasional', have.filter(x => x > n).length, 'var(--c1)'], ['Sama atau di bawah nasional', have.filter(x => x <= n).length, 'var(--c3)'], ['Tanpa data', v.length - have.length, 'var(--nodata)']];
    const r = 80, len = 2 * Math.PI * r, cx = w / 2; let acc = 0, g = '';
    parts.forEach(([t, c, col]) => { if (!c) return; const s = len * c / v.length; g += `<circle class="m" cx="${cx}" cy="110" r="${r}" fill="none" stroke="${col}" stroke-width="34" stroke-dasharray="${s} ${len - s}" stroke-dashoffset="${-acc}" transform="rotate(-90 ${cx} 110)" ${mark(`${t}: ${c} (${C.fmt(c / v.length * 100, 1)}%)`)}/>`; acc += s; });
    g += txt(cx, 112, C.fmt(n), 'middle', 'big') + txt(cx, 130, 'nasional', 'middle');
    return svg(w, 220, g, 'Donat posisi terhadap nasional') + `<p class="note">${parts.map(p => `<i style="background:${p[2]}"></i>${p[0]}: ${p[1]}`).join(' ')}</p>`;
  },
  delta(w) {
    const y = C.S.year, m = C.S.metric; if (y === 2022) return '<p class="nodata-box">2022 adalah tahun dasar. Pilih 2023–2025.</p>';
    const l = C.D.provList.map(p => ({ p, d: C.val(p, y, m) != null && C.val(p, y - 1, m) != null ? C.val(p, y, m) - C.val(p, y - 1, m) : null })).filter(o => o.d != null).sort((a, b) => b.d - a.d);
    if (!l.length) return empty;
    const W = Math.max(w, l.length * 17), h = 230, mx = Math.max(...l.map(o => Math.abs(o.d)), 1), z = h / 2, bw = W / l.length;
    let g = `<line class="axis" x1="0" x2="${W}" y1="${z}" y2="${z}"/>` + txt(W - 2, 14, '+' + C.fmt(mx, 1), 'end') + txt(2, h - 6, '−' + C.fmt(mx, 1));
    l.forEach((o, i) => { const bh = Math.abs(o.d) / mx * (z - 22); g += `<rect class="m" x="${i * bw + 2}" y="${o.d >= 0 ? z - bh : z}" width="${bw - 4}" height="${Math.max(bh, 1)}" fill="${o.d >= 0 ? 'var(--c4)' : 'var(--c5)'}" ${mark(`${o.p.name}: ${C.sgn(o.d)} (${y - 1}→${y})`, goP(o.p))}/>`; });
    return svg(W, h, g, 'Perubahan antartahun');
  },
  scatter(w) {
    const y = C.S.year, l = C.scope().filter(k => C.val(k, y, pick.x) != null && C.val(k, y, pick.y) != null);
    const opt = a => `<label>${a === 'x' ? 'Sumbu X' : 'Sumbu Y'} <select data-axis="${a}">${[0, 1, 2, 3].map(i => `<option value="${i}" ${pick[a] == i ? 'selected' : ''}>${C.esc(C.pillar(y, i))}</option>`).join('')}</select></label>`;
    const h = 280, L = 30, X = v => L + v / 100 * (w - L - 10), Y = v => 8 + (100 - v) / 100 * (h - 32);
    let g = '';
    for (let t = 0; t <= 100; t += 25) g += `<line class="grid" x1="${L}" x2="${w - 10}" y1="${Y(t)}" y2="${Y(t)}"/>` + txt(L - 6, Y(t) + 4, t, 'end') + txt(X(t), h - 6, t, t === 100 ? 'end' : 'middle');
    l.forEach(k => g += `<circle class="m" cx="${X(C.val(k, y, pick.x))}" cy="${Y(C.val(k, y, pick.y))}" r="${k.id === C.S.kab ? 8 : 3.5}" fill="var(--c${k.id === C.S.kab ? 3 : 1})" fill-opacity=".7" ${mark(`${k.n}: X ${C.fmt(C.val(k, y, pick.x))} · Y ${C.fmt(C.val(k, y, pick.y))}`)} data-go="${goK(k)}"/>`);
    return `<div class="picks">${opt('x')}${opt('y')}</div>` + (l.length ? svg(w, h, g, 'Diagram pencar') : empty);
  },
  range(w) {
    const y = C.S.year, m = C.S.metric;
    const l = C.D.provList.map(p => ({ p, v: C.D.kabByProv[p.code].map(k => C.val(k, y, m)).filter(v => v != null).sort((a, b) => a - b) })).filter(o => o.v.length).sort((a, b) => med(b.v) - med(a.v));
    const L = Math.min(170, w * .4), h = l.length * 20 + 20, X = v => L + v / 100 * (w - L - 12);
    let g = axisX(w, h, L, 12, 100);
    l.forEach((o, i) => { const yy = i * 20 + 10, a = o.v[0], b = o.v[o.v.length - 1], md = med(o.v), n = o.p.name; g += txt(L - 8, yy + 4, C.esc(n.length > 20 ? n.slice(0, 19) + '…' : n), 'end', o.p.code === C.S.prov ? 'b' : '') + `<g class="m" ${mark(`${n}: min ${C.fmt(a)} · median ${C.fmt(md)} · maks ${C.fmt(b)}`, goP(o.p))}><rect x="${X(a)}" y="${yy - 7}" width="${Math.max(X(b) - X(a), 4)}" height="14" fill="transparent"/><line x1="${X(a)}" x2="${X(b)}" y1="${yy}" y2="${yy}" stroke="var(--c1)" stroke-width="4" stroke-opacity=".45"/><circle cx="${X(md)}" cy="${yy}" r="5" fill="var(--c1)"/></g>`; });
    return l.length ? '<p class="note">Garis: rentang terendah–tertinggi. Titik: median.</p>' + `<div class="scroll-y">${svg(w, h, g, 'Rentang per provinsi')}</div>` : empty;
  },
  heat() {
    const y = C.S.year;
    return `<div class="scroll-y"><table class="heat"><thead><tr><th>Provinsi</th><th>Indeks</th>${[0, 1, 2, 3].map(i => `<th>${C.esc(C.pillar(y, i))}</th>`).join('')}</tr></thead><tbody>${C.ranked(C.D.provList, y, 'i').map(p => `<tr class="${p.code === C.S.prov ? 'me' : ''}"><th><button data-go="${goP(p)}">${C.esc(p.name)}</button></th>${['i', '0', '1', '2', '3'].map(k => { const v = C.val(p, y, k); return `<td style="--a:${v == null ? 0 : Math.round(v * .75)}%">${C.fmt(v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
};

function paint(id) {
  const box = $('#v-' + id), sc = box.querySelector('.scroll-y'), top = sc ? sc.scrollTop : 0;
  box.innerHTML = R[id](Math.max(260, box.clientWidth));
  const n = box.querySelector('.scroll-y'); if (n) n.scrollTop = top;
}
const paintAll = () => C && TITLES.forEach(t => paint(t[0]));

const grid = $('#viz');
grid.innerHTML = TITLES.map(([id, t, wide], i) => `<article class="card${wide ? ' wide' : ''}"><h3>${i + 1}. ${t}</h3><div class="viz" id="v-${id}"><p class="nodata-box">Grafik belum termuat. Muat ulang halaman dengan Ctrl+Shift+R.</p></div></article>`).join('');
const tip = $('#vtip');
function show(e) {
  const t = e.target.closest('[data-tip]'); if (!t) { tip.hidden = true; return; }
  const r = t.getBoundingClientRect(), x = e.clientX ?? r.left, y = e.clientY ?? r.top;
  tip.textContent = t.dataset.tip; tip.hidden = false;
  tip.style.left = Math.max(8, Math.min(x + 12, innerWidth - tip.offsetWidth - 8)) + 'px'; tip.style.top = Math.max(8, y - tip.offsetHeight - 10) + 'px';
}
['pointermove', 'pointerdown', 'focusin'].forEach(ev => grid.addEventListener(ev, show));
grid.addEventListener('pointerleave', () => tip.hidden = true);
addEventListener('scroll', () => tip.hidden = true, { passive: true });
grid.addEventListener('click', e => {
  const s = e.target.closest('[data-series]');
  if (s) { off.has(s.dataset.series) ? off.delete(s.dataset.series) : off.add(s.dataset.series); paint('trend'); return; }
  const g = e.target.closest('[data-go]'); if (g) C.go(...g.dataset.go.split('|'));
});
grid.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('g[data-go],rect[data-go],circle[data-go]')) { e.preventDefault(); C.go(...e.target.dataset.go.split('|')); } });
grid.addEventListener('change', e => { if (e.target.dataset.axis) { pick[e.target.dataset.axis] = e.target.value; paint('scatter'); } });
let lastW = 0, timer;
new ResizeObserver(() => { if (grid.clientWidth === lastW) return; lastW = grid.clientWidth; clearTimeout(timer); timer = setTimeout(paintAll, 120); }).observe(grid);
document.addEventListener('dsi:render', e => { C = e.detail; $('#viz-sub').textContent = `${C.nameOf(C.cur())} · ${C.S.year}. Mengikuti tahun, indikator, dan wilayah yang dipilih di atas.`; paintAll(); });
})();
