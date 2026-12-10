/* IAL Revise: topic PDF packs.
   Builds one PDF in the student's own browser from the official question papers and mark schemes:
   a cover with contents, each chosen question cut out along its own lines (inside the paper's answer box) and stacked on A4 pages,
   then the mark-scheme rows for the same questions. Nothing is uploaded or stored on a server.
   Libraries: pdf-lib (MIT), @pdf-lib/fontkit (MIT), PDF.js (Apache 2.0); font: Atkinson Hyperlegible Next (OFL). */

let L = null;
export function setLibs(libs){ L = libs; }

const PAD = 5;
const GREY = () => L.PDFLib.rgb(0.42, 0.42, 0.45), INK = () => L.PDFLib.rgb(0.1, 0.1, 0.12), WHITE = () => L.PDFLib.rgb(1, 1, 1), LINE = () => L.PDFLib.rgb(0.82, 0.82, 0.85);
const NAVY = () => L.PDFLib.rgb(0.063, 0.102, 0.18), GOLD = () => L.PDFLib.rgb(0.788, 0.663, 0.431), SOFT = () => L.PDFLib.rgb(0.79, 0.81, 0.86), BROWN = () => L.PDFLib.rgb(0.45, 0.33, 0.12), LINK = () => L.PDFLib.rgb(0.094, 0.373, 0.647), BOXL = () => L.PDFLib.rgb(0.55, 0.56, 0.6);
const LBL = /^\*?\s*(\d{1,2})\s*\.?\s*(?:\(|$|[a-h](?:[ivx]+)?(?![a-z])|\s[a-h]\s*$)/;
const HDR = /^(Question\s*(Number|No\.?|number)?|Qu|Qn|Q)\.?\s*(Number|No\.?)?$/i;

/* ---------- reading the source PDFs ---------- */
function textItems(tc){
  const its = tc.items.filter(it => it.str && it.str.trim()).map(it => ({ s: it.str, x: it.transform[4], y: it.transform[5], w: it.width || 0,
    h: Math.hypot(it.transform[2], it.transform[3]) || 10, r: Math.abs(it.transform[1]) > Math.abs(it.transform[0]) }));
  /* glue pieces of one word back together ("1" "5" "(a)" -> "15(a)") */
  its.sort((a, b) => (b.y - a.y) || (a.x - b.x)); const m = [];
  for (const it of its){ const l = m[m.length - 1];
    if (l && !l.r && !it.r && Math.abs(l.y - it.y) < 2 && it.x >= l.x && it.x - (l.x + l.w) < 2.5){ l.s += it.s; l.w = it.x + it.w - l.x; } else m.push({ ...it }); }
  m.forEach(x => x.s = x.s.trim());
  return m.filter(x => x.s);
}
function makeSrc(url, buf){
  return { url, buf, pj: null, pl: null, pages: new Map(), n: 0 };
}
async function openSrc(S){
  if (!S.pj){ S.pj = await L.pdfjs.getDocument({ data: new Uint8Array(S.buf.slice(0)), verbosity: 0, isEvalSupported: false }).promise; S.n = S.pj.numPages; }
  if (!S.pl){ S.pl = await L.PDFLib.PDFDocument.load(S.buf, { ignoreEncryption: true, updateMetadata: false }); S.enc = S.pl.isEncrypted; }
}
function page(S, i){
  if (i < 1 || i > S.n) return Promise.resolve(null);
  if (!S.pages.has(i)) S.pages.set(i, (async () => { const p = await S.pj.getPage(i); const tc = await p.getTextContent(); return { i, items: textItems(tc), view: p.view, rot: p.rotate || 0, pj: p }; })());
  return S.pages.get(i);
}

/* the paper's own answer box: the biggest drawn rectangle on the page, in page coordinates (pdf.js gives each path's
   extent; the page's transforms are followed). The hatched side strips and edge marks sit just outside it. */
function boxOf(S, i){
  S._box = S._box || new Map(); if (S._box.has(i)) return S._box.get(i);
  const pr = (async () => { try {
    const P = await page(S, i); if (!P || P.rot) return null; const v = P.view, pw = v[2] - v[0], phh = v[3] - v[1], O = L.pdfjs.OPS;
    const ol = await P.pj.getOperatorList(); let m = [1, 0, 0, 1, 0, 0]; const st = []; let best = null;
    const mul = (a, b) => [a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1], a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3], a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5]];
    for (let k = 0; k < ol.fnArray.length; k++){ const f = ol.fnArray[k], a = ol.argsArray[k];
      if (f === O.save) st.push(m.slice()); else if (f === O.restore) m = st.pop() || [1, 0, 0, 1, 0, 0];
      else if (f === O.transform) m = mul(m, a);
      else if (f === O.paintFormXObjectBegin){ st.push(m.slice()); if (a && a[0]) m = mul(m, a[0]); }
      else if (f === O.paintFormXObjectEnd) m = st.pop() || m;
      else if (f === O.constructPath && a && a[2]){ const q = a[2], c = [[q[0], q[2]], [q[1], q[3]], [q[0], q[3]], [q[1], q[2]]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
        const xs = c.map(z => z[0]), ys = c.map(z => z[1]), b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], bw = b[2] - b[0], bh = b[3] - b[1];
        if (bw > pw * 0.6 && bh > phh * 0.5 && bw < pw * 0.97 && b[0] >= v[0] - 1 && b[2] <= v[2] + 1 && b[1] >= v[1] - 1 && b[3] <= v[3] + 1 && (!best || bw * bh > (best[2] - best[0]) * (best[3] - best[1]))) best = b; } }
    return best;
  } catch(e){ return null; } })();
  S._box.set(i, pr); return pr;
}

/* ---------- where a question starts and ends in the question paper ---------- */
function qLabel(P, n){
  if (!P || P.rot) return null;
  const x0 = P.view[0], y0 = P.view[1];
  const c = P.items.filter(it => !it.r && it.x - x0 < 80 && it.y - y0 > 55 && (() => { const m = /^(\d{1,2})(?:\.|\s|$|\s*\()/.exec(it.s); return m && +m[1] === n; })());
  if (!c.length) return null;
  const it = c.reduce((a, b) => b.y > a.y ? b : a);
  return { y: it.y, top: it.y + it.h * 0.95 + PAD };
}
function qTotal(P, n){
  if (!P || P.rot) return null;
  const it = P.items.find(it => { const m = /Total\s+for\s+Question\s+(\d+)/i.exec(it.s); return m && +m[1] === n; });
  return it ? { bottom: it.y - PAD - 2 } : null;
}
async function qGeo(S, q){
  let sp = q.p, top = null;
  for (let i = q.p; i <= Math.min(q.p + 4, S.n); i++){ const P = await page(S, i), lab = qLabel(P, q.q); if (lab){ sp = i; top = lab.top; break; } }
  let ep = null, bottom = null;
  const lim = Math.min(S.n, Math.max(q.pn || 0, sp) + (q.pn ? 1 : 10));
  for (let i = sp; i <= lim; i++){ const t = qTotal(await page(S, i), q.q); if (t){ ep = i; bottom = t.bottom; break; } }
  if (ep === null){
    if (q.pn && q.pn >= sp){ const P = await page(S, q.pn), lab = qLabel(P, q.q + 1);
      if (lab && (q.pn === sp || P.view[3] - lab.top > 70)){ ep = q.pn; bottom = lab.top + 2; } else { ep = Math.max(sp, q.pn - 1); } }
    else ep = sp;
  }
  if (ep === sp && top !== null && bottom !== null && bottom >= top) bottom = null;
  return { sp, top, ep, bottom };
}

/* ---------- where a question's rows are in the mark scheme ---------- */
function mLabel(P, n){
  if (!P || P.rot) return null;
  const body = P.items.filter(it => !it.r && it.y - P.view[1] > 50 && P.view[3] - it.y > 30);
  if (!body.length) return null;
  const hd = body.filter(it => HDR.test(it.s));
  const minX = hd.length ? Math.min(...hd.map(h => h.x)) - 12 : Math.min(...body.map(it => it.x));
  const c = body.filter(it => it.x >= minX - 2 && it.x <= minX + 48 && (() => { const m = it.s.match(LBL); return m && +m[1] === n; })());
  if (!c.length) return null;
  const it = c.reduce((a, b) => b.y > a.y ? b : a);
  /* a header row ("Question | Answer | Mark", sometimes with the question text in it) just above the label belongs to this question */
  let top = it.y + it.h * 0.95 + PAD;
  const labs = body.filter(o => o !== it && o.x >= minX - 2 && o.x <= minX + 48 && LBL.test(o.s));
  const near = hd.filter(h => h.y > it.y && h.y - it.y < 150 && !labs.some(o => o.y > it.y + 1 && o.y < h.y));
  if (near.length){ const h0 = near.reduce((a, b) => b.y < a.y ? b : a); let yy = h0.y + h0.h;
    const above = body.filter(o => o.y > h0.y).sort((a, b) => a.y - b.y);
    for (const o of above){ if (o.y - yy > 16) break; yy = Math.max(yy, o.y + o.h); }
    top = Math.max(top, yy + PAD); }
  return { top, hdrBottom: null };
}
function hasTable(P){ return P && P.items.some(it => HDR.test(it.s)); }
async function mGeo(S, q){
  let sp = q.mp, top = null, hdr = null;
  for (let i = q.mp; i <= Math.min(q.mp + 2, S.n); i++){ const lab = mLabel(await page(S, i), q.q); if (lab){ sp = i; top = lab.top; hdr = lab.hdrBottom; break; } }
  let ep = sp, cut = null;
  if (q.mpn && q.mpn >= sp){
    const P = await page(S, q.mpn), lab = mLabel(P, q.q + 1);
    if (lab){ const room = (lab.hdrBottom || P.view[3] - 40) - lab.top;
      if (q.mpn === sp || room > 40){ ep = q.mpn; cut = lab.top + 1; } else ep = Math.max(sp, q.mpn - 1); }
    else ep = q.mpn;
  } else {
    for (let i = sp + 1; i <= Math.min(sp + 3, S.n); i++){ const P = await page(S, i); if (hasTable(P)) ep = i; else break; }
  }
  if (ep === sp && top !== null && cut !== null && cut >= top) cut = null;
  return { sp, top, hdr, ep, cut };
}

/* ---------- drawing ---------- */
function safe(s, font){ s = String(s).replace(/[→]/g, '-').replace(/[‘’]/g, '’').replace(/[“”]/g, '"');
  try { font.encodeText(s); return s; } catch(e){ return s.replace(/[^\x20-\x7E -ÿ–—’]/g, '?'); } }
function wrapText(t, font, size, w){ const words = String(t).split(/\s+/), out = []; let line = '';
  for (const wd of words){ const tr = line ? line + ' ' + wd : wd; if (font.widthOfTextAtSize(tr, size) > w && line){ out.push(line); line = wd; } else line = tr; }
  if (line) out.push(line); return out; }
function fit(t, font, size, w){ if (font.widthOfTextAtSize(t, size) <= w) return t; while (t.length > 1 && font.widthOfTextAtSize(t + '…', size) > w) t = t.slice(0, -1); return t + '…'; }
function blank(pg, v, yLo, yHi, note, F){
  yLo = Math.max(yLo, v[1]); yHi = Math.min(yHi, v[3]); if (yHi - yLo < 2) return;
  pg.drawRectangle({ x: v[0], y: yLo, width: v[2] - v[0], height: yHi - yLo, color: WHITE() });
  if (note && yHi - yLo > 26){ const s = 7.5, w = F.r.widthOfTextAtSize(note, s); pg.drawText(note, { x: (v[0] + v[2]) / 2 - w / 2, y: (yLo + yHi) / 2 - 3, size: s, font: F.r, color: LINE() }); }
}
function strip(pg, v, text, F){
  const y = v[3] - 15, x = v[0] + 28; text = fit(text, F.r, 7.5, v[2] - v[0] - 60);
  pg.drawRectangle({ x: x - 4, y: y - 4, width: Math.min(v[2] - v[0] - 48, F.r.widthOfTextAtSize(text, 7.5) + 8), height: 13, color: WHITE() });
  pg.drawText(text, { x, y, size: 7.5, font: F.r, color: GREY() });
}
function addLink(doc, pg, x, y, w, h, url){
  const { PDFName, PDFString } = L.PDFLib;
  const a = doc.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y, x + w, y + h], Border: [0, 0, 0], A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) } });
  const ref = doc.context.register(a);
  const ex = pg.node.lookup(PDFName.of('Annots'));
  if (ex) ex.push(ref); else pg.node.set(PDFName.of('Annots'), doc.context.obj([ref]));
}
async function _unused(out, S, i){
  const [pg] = await out.copyPages(S.pl, [i - 1]);
  out.addPage(pg);
  try { pg.node.wrapContentStreams(out.context.register(out.context.stream('q')), out.context.register(out.context.stream('Q'))); } catch(e){}
  return pg;
}


/* hidden layers: some papers carry print-only layers (crop guides, answer grids) that must stay hidden in the copy */
function offNames(S){
  const { PDFName, PDFDict, PDFArray } = L.PDFLib, set = new Set();
  try { const ocp = S.pl.catalog.lookup(PDFName.of('OCProperties'), PDFDict), D = ocp && ocp.lookup(PDFName.of('D'), PDFDict), off = D && D.lookup(PDFName.of('OFF'), PDFArray);
    if (off) for (let i = 0; i < off.size(); i++){ const g = off.lookup(i, PDFDict), n = g && g.lookup(PDFName.of('Name')); if (n) set.add(n.decodeText ? n.decodeText() : String(n)); } } catch(e){}
  return set;
}
function collectOCGs(doc, res, acc, seen){
  const { PDFName, PDFDict, PDFRef, PDFStream, PDFArray } = L.PDFLib;
  if (!res || seen.has(res)) return; seen.add(res);
  const R = res instanceof PDFDict ? res : null; if (!R) return;
  const props = R.lookup(PDFName.of('Properties'));
  if (props instanceof PDFDict) for (const [, v] of props.entries()){ const ref = v instanceof PDFRef ? v : null, o = doc.context.lookup(v);
    if (!(o instanceof PDFDict)) continue; const t = o.lookup(PDFName.of('Type'));
    if (t && t.toString() === '/OCG' && ref) acc.set(ref.toString(), { ref, o });
    if (t && t.toString() === '/OCMD'){ let gs = o.lookup(PDFName.of('OCGs')); const list = gs instanceof PDFArray ? gs.asArray() : gs ? [o.get(PDFName.of('OCGs'))] : [];
      list.forEach(r => { if (r instanceof PDFRef){ const g = doc.context.lookup(r); if (g instanceof PDFDict) acc.set(r.toString(), { ref: r, o: g }); } }); } }
  const xo = R.lookup(PDFName.of('XObject'));
  if (xo instanceof PDFDict) for (const [, v] of xo.entries()){ const st = doc.context.lookup(v); if (st instanceof PDFStream){ const oc = st.dict.get(PDFName.of('OC'));
      if (oc instanceof PDFRef){ const g = doc.context.lookup(oc); if (g instanceof PDFDict && String(g.lookup(PDFName.of('Type'))) === '/OCG') acc.set(oc.toString(), { ref: oc, o: g }); }
      collectOCGs(doc, st.dict.lookup(PDFName.of('Resources')), acc, seen); } }
}

/* ---------- the pack ---------- */
export async function buildPack(spec, opts = {}){
  const { PDFDocument, rgb } = L.PDFLib;
  const prog = opts.onProgress || (() => {}), stop = () => { if (opts.signal && opts.signal.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  const fetcher = opts.fetch || (u => fetch(u, { mode: 'cors', signal: opts.signal }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }));
  const items = spec.items.slice();
  const can = opts.canFetch || (() => true);
  const urls = [...new Set(items.flatMap(x => [x.qp, x.mp ? x.ms : null]).filter(u => u && can(u)))];
  const SRC = new Map(); let k = 0;
  for (const u of urls){ stop(); prog({ stage: 'fetch', done: k++, total: urls.length });
    try { const b = await fetcher(u); const S = makeSrc(u, b); await openSrc(S); if (S.enc) throw new Error('encrypted'); SRC.set(u, S); } catch(e){ if (e && e.name === 'AbortError') throw e; SRC.set(u, null); } }
  prog({ stage: 'fetch', done: urls.length, total: urls.length });

  const out = await PDFDocument.create();
  out.registerFontkit(L.fontkit);
  const F = { r: await out.embedFont(opts.fonts.r, { subset: true }), b: await out.embedFont(opts.fonts.b, { subset: true }) };
  out.setTitle(spec.title); out.setAuthor('IAL Revise'); out.setCreator('IAL Revise (ungkoon145.github.io/ial-study-hub)'); out.setSubject(spec.subtitle || '');

  /* runs: back-to-back questions from the same paper (e.g. Q1-Q5 multiple choice) are kept together, so shared pages appear once */
  const runs = [];
  for (const x of items){ const r = runs[runs.length - 1], l = r && r.items[r.items.length - 1];
    if (l && l.qp === x.qp && x.q === l.q + 1 && SRC.get(x.qp)) r.items.push(x); else runs.push({ items: [x] }); }
  const label = (r, ms) => { const a = r.items[0], z = r.items[r.items.length - 1], m = r.items.reduce((s, x) => s + x.m, 0);
    const ses = String(a.ses).replace(/^(January|June|October|November|May)\b/, w => w.slice(0, 3));
    return (ms ? 'Mark scheme · ' : '') + ses + ' · ' + (r.items.length > 1 ? 'Q' + a.q + '–' + z.q : 'Q' + a.q) + (ms ? '' : ' · ' + m + ' mark' + (m === 1 ? '' : 's')); };

  /* work out every page segment first, then copy each source's pages in one go so fonts and images are shared */
  const segs = [], inPdf = [], online = [], diag = [];
  let n = 0;
  for (const r of runs){ stop(); prog({ stage: 'questions', done: n, total: items.length }); n += r.items.length;
    const a = r.items[0], z = r.items[r.items.length - 1], S = SRC.get(a.qp);
    if (!S){ online.push(...r.items); continue; }
    let g1, g2; try { g1 = await qGeo(S, a); g2 = r.items.length > 1 ? await qGeo(S, z) : g1; } catch(e){ g1 = g2 = { sp: a.p, top: null, ep: a.p, bottom: null }; }
    if (g1.top === null || g2.bottom === null) diag.push('Q' + a.q + (g1.top === null ? ' no-start' : '') + (g2.bottom === null ? ' no-end' : ''));
    const sp = g1.sp, ep = Math.max(g2.ep, sp), first = segs.length;
    for (let i = sp; i <= ep; i++) segs.push({ S, i, top: i === sp ? g1.top : null, bottom: i === ep && (ep > sp || g1.top === null || g2.bottom === null || g2.bottom < g1.top) ? g2.bottom : null, tag: label(r, false), note: 'part of another question hidden', rid: 'q' + first });
    for (const x of r.items){ x.seg = first; inPdf.push(x); }
    if (r.items.length > 1) for (const x of r.items){ try { const g = await qGeo(S, x); const off = g.sp - sp; if (off >= 0 && off <= ep - sp) x.seg = first + off; } catch(e){} }
  }
  const msRuns = [];
  for (const r of runs){ const ok = r.items.filter(x => x.ms && x.mp && SRC.get(x.ms) && SRC.get(x.qp));
    let cur = null; for (const x of ok){ const l = cur && cur.items[cur.items.length - 1]; if (l && l.ms === x.ms && x.q === l.q + 1) cur.items.push(x); else { cur = { items: [x] }; msRuns.push(cur); } } }
  const msSegs = [];
  n = 0;
  for (const r of msRuns){ stop(); prog({ stage: 'marks', done: n, total: msRuns.length }); n++;
    const a = r.items[0], z = r.items[r.items.length - 1], S = SRC.get(a.ms);
    let g1, g2; try { g1 = await mGeo(S, a); g2 = r.items.length > 1 ? await mGeo(S, z) : g1; } catch(e){ g1 = g2 = { sp: a.mp, top: null, hdr: null, ep: a.mp, cut: null }; }
    if (g1.top === null) diag.push('MS Q' + a.q + ' no-start');
    const sp = g1.sp, ep = Math.max(g2.ep, sp), first = msSegs.length;
    for (let i = sp; i <= ep; i++){ if (i > S.n) break; msSegs.push({ S, i, top: i === sp ? g1.top : null, hdr: i === sp ? g1.hdr : null, bottom: i === ep && (ep > sp || g1.top === null || g2.cut === null || g2.cut < g1.top) ? g2.cut : null, tag: label(r, true), note: 'other questions hidden', ms: true, rid: 'm' + first }); }
    for (const x of r.items) x.mseg = first;
    if (r.items.length > 1) for (const x of r.items){ try { const g = await mGeo(S, x); const off = g.sp - sp; if (off >= 0 && first + off < msSegs.length) x.mseg = first + off; } catch(e){} }
  }
  inPdf.forEach(x => { if (x.mseg === undefined) x.msOnline = true; });
  const sesS = x => String(x.ses).replace(/^(January|June|October|November|May)\b/, w => w.slice(0, 3));
  const relabel = (list, key, ms) => { let last = null; list.forEach((g, k) => { const qs = inPdf.filter(x => x[key] === k);
    if (qs.length){ const a = qs[0], z = qs[qs.length - 1], m = qs.reduce((t, x) => t + x.m, 0); last = z;
      g.tag = (ms ? 'Mark scheme · ' : '') + sesS(a) + ' · ' + (qs.length > 1 ? 'Q' + a.q + '–' + z.q : 'Q' + a.q) + (ms ? '' : ' · ' + m + ' mark' + (m === 1 ? '' : 's')); }
    else if (last && g.S === (list[k - 1] || {}).S) g.tag = (ms ? 'Mark scheme · ' : '') + sesS(last) + ' · Q' + last.q + ' continued'; }); };
  relabel(segs, 'seg', false); relabel(msSegs, 'mseg', true);

  /* layout: every question is cut out along its own lines and stacked down A4 pages. On question papers the cut is made just
     inside the paper's answer box, so the side strips and edge marks fall away, and a fresh closed box is drawn round it. */
  const W = 595.28, H = 841.89, SIDE = 20, TOPY = H - 30, BOTY = 30, LAB = 13, GAP = 14, PADH = 6, PADV = 6;
  const { PDFName, PDFString, PDFHexString, PDFNull, PDFNumber, degrees } = L.PDFLib;
  const PG = new Map(); for (const g of segs.concat(msSegs)) PG.set(g, await page(g.S, g.i));
  const blocks = [];
  const addSegs = async (list, ms) => {
    if (ms) blocks.push({ divider: true });
    for (const g of list){ const P = PG.get(g); g.v = P.view; g.rot = (((P.rot || 0) % 360) + 360) % 360;
      if (g.rot){ blocks.push({ g, tags: [g.tag] }); continue; }
      const v = g.v; let xl = v[0], xr = v[2], yl = v[1], yh = v[3], framed = false;
      if (!ms && P.items.some(it => /^\s*BLANK\s+PAGE\s*$/i.test(it.s)) && blocks.length && !blocks[blocks.length - 1].divider){ g.into = blocks[blocks.length - 1]; continue; } /* the paper's own blank pages are left out */
      if (!ms){ const b = await boxOf(g.S, g.i); if (b){ xl = b[0] + 1.8; xr = b[2] - 1.8; yl = b[1] + 6; yh = b[3] - 6; framed = true; } }
      let lo = g.bottom !== null && g.bottom !== undefined ? Math.max(g.bottom - 2, yl) : yl;
      let hi = g.top !== null && g.top !== undefined ? Math.min(g.top + 2, yh) : yh;
      if (ms && g.hdr !== null && g.hdr !== undefined && g.hdr > hi) hi = Math.min(yh, g.hdr + 4);
      if (ms){ /* mark-scheme pages: trim the empty paper above and below the rows */
        const body = P.items.filter(it => !it.r && it.y - v[1] > 50 && v[3] - it.y > 30);
        if (body.length){ if (g.bottom === null || g.bottom === undefined) lo = Math.max(lo, Math.min(...body.map(it => it.y)) - 14);
          if (g.top === null || g.top === undefined) hi = Math.min(hi, Math.max(...body.map(it => it.y + it.h)) + 10); } }
      if (hi - lo < 8){ lo = yl; hi = yh; }
      const l = blocks[blocks.length - 1];
      if (l && l.cut && l.g.S === g.S && l.g.i === g.i && hi >= l.lo - 30){ l.lo = Math.min(l.lo, lo); l.hi = Math.max(l.hi, hi); if (!l.tags.includes(g.tag)) l.tags.push(g.tag); g.into = l; continue; }
      blocks.push({ cut: true, g, xl, xr, lo, hi, framed, tags: [g.tag] }); }
  };
  await addSegs(segs, false); if (msSegs.length) await addSegs(msSegs, true);
  const pagesOut = blocks;
  const OCG = new Map(), OFF = new Set();
  const noteOCG = (S, resList) => { if (!S.pl.catalog.has(PDFName.of('OCProperties'))) return; const offs = S._off || (S._off = offNames(S));
    const acc = new Map(), seen = new Set(); resList.forEach(r => collectOCGs(out, r, acc, seen));
    for (const [key, g] of acc){ OCG.set(key, g.ref); const n = g.o.lookup(PDFName.of('Name')); if (n && offs.has(n.decodeText ? n.decodeText() : String(n))) OFF.add(key); } };
  const bySrc = new Map(); pagesOut.forEach(B => { if (B.divider) return; if (!bySrc.has(B.g.S)) bySrc.set(B.g.S, []); bySrc.get(B.g.S).push(B); });
  for (const [S, list] of bySrc){ stop();
    const emb = await out.embedPages(list.map(B => S.pl.getPage(B.g.i - 1)), list.map(B => B.cut ? { left: B.xl, bottom: B.lo, right: B.xr, top: B.hi } : { left: B.g.v[0], bottom: B.g.v[1], right: B.g.v[2], top: B.g.v[3] }));
    list.forEach((B, j) => B.emb = emb[j]);
    list.forEach(B => { try { const o = B.emb.ref ? out.context.lookup(B.emb.ref) : null; if (o && o.dict) noteOCG(S, [o.dict.lookup(PDFName.of('Resources'))]); } catch(e){} });
  }

  /* how many cover/contents pages: worked out first, so they can sit at the front */
  const short = s => String(s).replace(/^January /, 'Jan ').replace(/^June /, 'Jun ').replace(/^October /, 'Oct ').replace(/^November /, 'Nov ').replace(/^May /, 'May ');
  const groups = []; inPdf.forEach(x => { let g = groups.find(z => z.t === x.topic); if (!g){ g = { t: x.topic, xs: [] }; groups.push(g); } g.xs.push(x); });
  const showHeads = groups.length > 1, ROW = 16, HEAD = 22, C0 = 440, C1 = TOPY - 24;
  const lines = []; groups.forEach(g => { if (showHeads) lines.push({ head: g.t }); g.xs.forEach(x => lines.push({ x })); });
  const cpages = []; { let y = C0, cur = []; for (const l of lines){ const h = l.head ? HEAD : ROW; if (y - h < BOTY + 30 || (l.head && y - h - ROW < BOTY + 30)){ cpages.push(cur); cur = []; y = C1; } l.y = y; y -= h; cur.push(l); } cpages.push(cur); }
  const coverN = cpages.length + (online.length ? 1 : 0);
  for (let i = 0; i < coverN; i++) out.addPage([W, H]);

  /* content flow: blocks stack down each A4 page; one that doesn't fit starts a new page */
  let pg = null, fy = 0;
  const fresh = () => { pg = out.addPage([W, H]); fy = TOPY - 6; };
  const rbox = (p, x, y, w, h, r) => p.drawSvgPath('M ' + r + ' 0 H ' + (w - r) + ' A ' + r + ' ' + r + ' 0 0 1 ' + w + ' ' + r + ' V ' + (h - r) + ' A ' + r + ' ' + r + ' 0 0 1 ' + (w - r) + ' ' + h + ' H ' + r + ' A ' + r + ' ' + r + ' 0 0 1 0 ' + (h - r) + ' V ' + r + ' A ' + r + ' ' + r + ' 0 0 1 ' + r + ' 0 Z',
    { x, y: y + h, borderColor: BOXL(), borderWidth: 0.9 });
  for (const B of pagesOut){ stop();
    if (B.divider){ pg = out.addPage([W, H]); B.page = pg; B.y = H - 300;
      pg.drawRectangle({ x: 0, y: H - 330, width: W, height: 4, color: GOLD() });
      pg.drawText('Mark schemes', { x: 56, y: H - 300, size: 30, font: F.b, color: NAVY() });
      pg = null; continue; }
    const g = B.g, v = g.v, rot = B.cut ? 0 : g.rot, ph = B.framed ? PADH : 0, pv = B.framed ? PADV : 0;
    const sw = B.cut ? B.xr - B.xl : (rot % 180 ? v[3] - v[1] : v[2] - v[0]), sh = B.cut ? B.hi - B.lo : (rot % 180 ? v[2] - v[0] : v[3] - v[1]);
    const s = Math.min(1, (W - 2 * SIDE - 2 * ph) / sw, (TOPY - 6 - BOTY - LAB - 2 * pv) / sh), w = sw * s, h = sh * s, bw = w + 2 * ph, bh = h + 2 * pv;
    if (!pg || fy - LAB - bh < BOTY) fresh();
    const bx = (W - bw) / 2, top = fy - LAB, by = top - bh, x0 = bx + ph, y0 = by + pv;
    pg.drawText(fit(safe(B.tags.join('   |   '), F.b), F.b, 8.5, W - 2 * SIDE - 70), { x: bx + 2, y: fy - 9, size: 8.5, font: F.b, color: GREY() });
    if (rot === 90) pg.drawPage(B.emb, { x: x0, y: y0 + h, xScale: s, yScale: s, rotate: degrees(-90) });
    else if (rot === 270) pg.drawPage(B.emb, { x: x0 + w, y: y0, xScale: s, yScale: s, rotate: degrees(90) });
    else if (rot === 180) pg.drawPage(B.emb, { x: x0 + w, y: y0 + h, xScale: s, yScale: s, rotate: degrees(180) });
    else pg.drawPage(B.emb, { x: x0, y: y0, xScale: s, yScale: s });
    if (B.framed) rbox(pg, bx, by, bw, bh, 8);
    B.page = pg; B.y = fy; g.page = pg; g.y = fy;
    fy = by - GAP;
  }
  segs.forEach(g => { if (g.into){ g.page = g.into.page; g.y = g.into.y; } });
  msSegs.forEach(g => { if (g.into){ g.page = g.into.page; g.y = g.into.y; } });
  if (OCG.size){ const refs = [...OCG.values()];
    out.catalog.set(PDFName.of('OCProperties'), out.context.obj({ OCGs: refs, D: { Order: refs, OFF: refs.filter(r => OFF.has(r.toString())) } })); }
  const all = out.getPages(), idx = p => all.indexOf(p) + 1, N = all.length;
  inPdf.forEach(x => { const a = segs[x.seg]; x.pg = a.page; x.py = a.y; x.pdfPage = idx(a.page); if (x.mseg !== undefined){ const m = msSegs[x.mseg]; x.mpg = m.page; x.my = m.y; x.msPage = idx(m.page); } });

  /* links and bookmarks */
  const dest = (p, y) => out.context.obj([p.ref, PDFName.of('XYZ'), PDFNull, PDFNumber.of(Math.round(y || H)), PDFNull]);
  const goTo = (p, x, y, w, h, to, ty) => { const a = out.context.register(out.context.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x, y, x + w, y + h], Border: [0, 0, 0], Dest: dest(to, ty) }));
    const ex = p.node.lookup(PDFName.of('Annots')); if (ex) ex.push(a); else p.node.set(PDFName.of('Annots'), out.context.obj([a])); };

  /* cover */
  prog({ stage: 'cover', done: 0, total: 1 });
  const c0 = all[0], M = 48, tot = inPdf.reduce((a, x) => a + x.m, 0), mins = spec.minsPerMark ? Math.round(tot * spec.minsPerMark / 5) * 5 : 0;
  c0.drawRectangle({ x: 0, y: H - 228, width: W, height: 228, color: NAVY() });
  c0.drawRectangle({ x: M, y: H - 64, width: 24, height: 17, borderColor: GOLD(), borderWidth: 0.9 });
  c0.drawText('IAL', { x: M + 3.5, y: H - 59.5, size: 8.5, font: F.r, color: GOLD() });
  c0.drawText('Revise', { x: M + 31, y: H - 60, size: 13, font: F.r, color: GOLD() });
  art(c0, W - 150, H - 196);
  const ttl = wrapText(safe(spec.unit || spec.title, F.b), F.b, 25, W - 2 * M - 120);
  ttl.slice(0, 2).forEach((l, i) => c0.drawText(l, { x: M, y: H - 132 - i * 30 - (ttl.length > 1 ? 0 : 10), size: 25, font: F.b, color: WHITE() }));
  c0.drawText(safe('Topic pack · ' + (spec.code || ''), F.r), { x: M, y: H - 196, size: 11, font: F.r, color: SOFT() });
  let y = H - 262;
  const facts = [[String(inPdf.length), inPdf.length === 1 ? 'question' : 'questions'], [String(tot), 'marks'], [mins ? (mins >= 60 ? Math.floor(mins / 60) + ' h' + (mins % 60 ? ' ' + mins % 60 : '') : mins + ' min') : '–', 'suggested time']];
  facts.forEach(([a, b], i) => { const fx = M + i * 120; c0.drawText(a, { x: fx, y, size: 20, font: F.b, color: INK() }); c0.drawText(b, { x: fx, y: y - 14, size: 8.5, font: F.r, color: GREY() }); });
  y -= 40;
  const meta = wrapText(safe(spec.topics.join('; ') + (spec.years ? '  ·  ' + spec.years : ''), F.r), F.r, 9.5, W - 2 * M).slice(0, 2);
  meta.forEach(l => { c0.drawText(l, { x: M, y, size: 9.5, font: F.r, color: GREY() }); y -= 13; });
  y -= 14;
  c0.drawText('Name', { x: M, y, size: 9, font: F.r, color: GREY() }); c0.drawLine({ start: { x: M + 32, y: y - 2 }, end: { x: M + 230, y: y - 2 }, thickness: 0.6, color: LINE() });
  c0.drawText('Date', { x: M + 246, y, size: 9, font: F.r, color: GREY() }); c0.drawLine({ start: { x: M + 272, y: y - 2 }, end: { x: M + 350, y: y - 2 }, thickness: 0.6, color: LINE() });
  const sc = 'Score       / ' + tot, scw = F.b.widthOfTextAtSize(sc, 10) + 18;
  c0.drawRectangle({ x: W - M - scw, y: y - 7, width: scw, height: 22, borderColor: GOLD(), borderWidth: 1 });
  c0.drawText(sc, { x: W - M - scw + 9, y, size: 10, font: F.b, color: INK() });
  /* contents */
  const X = { ses: M, q: M + 62, m: M + 92, sc: M + 160, lead: M + 200, pg: W - M - 74, ms: W - M - 40 };
  cpages.forEach((list, pi) => { const p = all[pi];
    const hy = pi === 0 ? C0 + 26 : TOPY;
    p.drawText(pi === 0 ? 'Contents' : 'Contents (continued)', { x: M, y: hy, size: pi === 0 ? 14 : 11, font: F.b, color: INK() });
    p.drawText('Page', { x: X.pg - 4, y: hy, size: 8, font: F.r, color: GREY() }); p.drawText('Mark scheme', { x: X.ms - 10, y: hy, size: 8, font: F.r, color: GREY() });
    for (const l of list){
      if (l.head){ p.drawText(fit(safe(l.head, F.b), F.b, 10, W - 2 * M), { x: M, y: l.y - 14, size: 10, font: F.b, color: BROWN() }); continue; }
      const x = l.x, cy = l.y - 12;
      p.drawText(safe(short(x.ses), F.r), { x: X.ses, y: cy, size: 9.5, font: F.r, color: INK() });
      p.drawText('Q' + x.q, { x: X.q, y: cy, size: 9.5, font: F.b, color: INK() });
      if (x.m === 1 && spec.mcq) ['A', 'B', 'C', 'D'].forEach((c, j) => { const bx = X.m + j * 15; p.drawRectangle({ x: bx, y: cy - 2.5, width: 11, height: 11, borderColor: LINE(), borderWidth: 0.7 }); p.drawText(c, { x: bx + 3, y: cy, size: 7, font: F.r, color: GREY() }); });
      else p.drawText(x.m + ' mark' + (x.m === 1 ? '' : 's'), { x: X.m, y: cy, size: 9.5, font: F.r, color: INK() });
      p.drawRectangle({ x: X.sc, y: cy - 3, width: 30, height: 13, borderColor: LINE(), borderWidth: 0.7 });
      const ow = '/ ' + x.m; p.drawText(ow, { x: X.sc + 28 - F.r.widthOfTextAtSize(ow, 7.5), y: cy, size: 7.5, font: F.r, color: GREY() });
      for (let lx = X.lead; lx < X.pg - 10; lx += 5) p.drawCircle({ x: lx, y: cy + 2, size: 0.45, color: LINE() });
      const pn = String(x.pdfPage); p.drawText(pn, { x: X.pg + 18 - F.b.widthOfTextAtSize(pn, 9.5), y: cy, size: 9.5, font: F.b, color: LINK() });
      goTo(p, M - 4, cy - 4, X.ms - M - 14, ROW, x.pg, x.py + 4);
      if (x.msPage){ const t = 'MS ' + x.msPage; p.drawText(t, { x: X.ms, y: cy, size: 9.5, font: F.r, color: LINK() }); goTo(p, X.ms - 4, cy - 4, 46, ROW, x.mpg, x.my + 4); }
      else if (x.ms){ p.drawText('online', { x: X.ms, y: cy, size: 9.5, font: F.r, color: LINK() }); addLink(out, p, X.ms - 4, cy - 4, 46, ROW, x.mp ? x.ms + '#page=' + x.mp : x.ms); }
    }
  });
  if (online.length){ const p = all[coverN - 1]; let oy = TOPY;
    p.drawText('Open online', { x: M, y: oy, size: 14, font: F.b, color: INK() }); oy -= 18;
    p.drawText('These couldn’t be added to this PDF. Tap to open.', { x: M, y: oy, size: 9.5, font: F.r, color: GREY() }); oy -= 24;
    for (const x of online.slice(0, 40)){
      p.drawText(fit(safe(short(x.ses) + '  ·  Q' + x.q + '  ·  ' + x.m + ' mark' + (x.m === 1 ? '' : 's'), F.r), F.r, 9.5, W - 2 * M - 130), { x: M, y: oy, size: 9.5, font: F.r, color: INK() });
      p.drawText('Question', { x: W - M - 118, y: oy, size: 9, font: F.b, color: LINK() }); addLink(out, p, W - M - 122, oy - 4, 52, 15, x.qp + '#page=' + x.p);
      if (x.ms){ p.drawText('Mark scheme', { x: W - M - 58, y: oy, size: 9, font: F.b, color: LINK() }); addLink(out, p, W - M - 62, oy - 4, 64, 15, x.mp ? x.ms + '#page=' + x.mp : x.ms); }
      oy -= 17; }
  }

  /* footers: page numbers everywhere, a Contents link on every page after the cover */
  const foot0 = safe((spec.made ? 'Made ' + spec.made + ' with IAL Revise  ·  ' : '') + 'For your own revision  ·  © Pearson Education Ltd.', F.r);
  all.forEach((p, i) => {
    const t = 'Page ' + (i + 1) + ' of ' + N, tw = F.r.widthOfTextAtSize(t, 8);
    p.drawText(t, { x: W - SIDE - 8 - tw, y: 14, size: 8, font: F.r, color: GREY() });
    if (i === 0) p.drawText(fit(foot0, F.r, 7.5, W - 2 * SIDE - 90), { x: SIDE + 8, y: 14, size: 7.5, font: F.r, color: GREY() });
    else { p.drawText(safe((spec.code || '') + ' topic pack', F.r), { x: SIDE + 8, y: 14, size: 8, font: F.r, color: GREY() });
      if (i >= coverN){ const cw = F.b.widthOfTextAtSize('Contents', 8.5); p.drawText('Contents', { x: W - SIDE - 8 - cw, y: TOPY + 9, size: 8.5, font: F.b, color: LINK() }); goTo(p, W - SIDE - 12 - cw, TOPY + 5, cw + 8, 16, all[0], H); } }
  });

  /* bookmarks */
  try {
    const qs = inPdf.map(x => ({ t: short(x.ses) + ' · Q' + x.q, p: x.pg, y: x.py + 4 }));
    const ms = inPdf.filter(x => x.mpg).map(x => ({ t: short(x.ses) + ' · Q' + x.q, p: x.mpg, y: x.my + 4 }));
    const div = pagesOut.find(B => B.divider);
    const top = [{ t: 'Contents', p: all[0], y: H }, { t: 'Questions', p: qs[0] && qs[0].p, y: qs[0] && qs[0].y, kids: qs }].concat(ms.length ? [{ t: 'Mark schemes', p: div ? div.page : ms[0].p, y: div ? H : ms[0].y, kids: ms }] : []).filter(o => o.p);
    const ctx = out.context, rootRef = ctx.nextRef();
    const build = (list, parent) => { const refs = list.map(() => ctx.nextRef());
      list.forEach((o, i) => { const d = { Title: PDFHexString.fromText(o.t), Parent: parent, Dest: dest(o.p, o.y) };
        if (i > 0) d.Prev = refs[i - 1]; if (i < list.length - 1) d.Next = refs[i + 1];
        if (o.kids && o.kids.length){ const kr = build(o.kids, refs[i]); d.First = kr[0]; d.Last = kr[kr.length - 1]; d.Count = -o.kids.length; }
        ctx.assign(refs[i], ctx.obj(d)); });
      return refs; };
    const tr = build(top, rootRef);
    ctx.assign(rootRef, ctx.obj({ Type: 'Outlines', First: tr[0], Last: tr[tr.length - 1], Count: tr.length }));
    out.catalog.set(PDFName.of('Outlines'), rootRef); out.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
  } catch(e){ diag.push('outline ' + e.message); }

  prog({ stage: 'save', done: 0, total: 1 });
  const bytes = await out.save({ useObjectStreams: true });
  for (const S of SRC.values()) if (S && S.pj) try { await S.pj.destroy(); } catch(e){}
  return { bytes, diag, included: inPdf.length, online: online.length, pages: N, marks: tot };
}
/* the site's lamp, open book and stars, as thin gold lines */
function art(p, x, y){ const c = GOLD(), t = 1;
  const L2 = (a, b, c2, d) => p.drawLine({ start: { x: x + a, y: y + b }, end: { x: x + c2, y: y + d }, thickness: t, color: c });
  L2(0, 0, 120, 0);
  L2(6, 0, 6, 8); L2(6, 8, 44, 8); L2(44, 8, 44, 0); L2(10, 8, 10, 14); L2(10, 14, 40, 14); L2(40, 14, 40, 8);
  L2(60, 14, 74, 24); L2(74, 24, 88, 14); L2(60, 14, 88, 14);
  L2(96, 0, 78, 52); L2(78, 52, 108, 82); p.drawCircle({ x: x + 78, y: y + 52, size: 1.6, borderColor: c, borderWidth: t });
  L2(100, 76, 122, 92); L2(122, 92, 112, 70); L2(112, 70, 100, 76);
  [[20, 104], [62, 116], [132, 60], [-6, 70], [38, 78]].forEach(([a, b]) => p.drawCircle({ x: x + a, y: y + b, size: 1, color: c }));
}
