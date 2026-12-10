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
  try { const lg = await out.embedPng(Uint8Array.from(atob(LOGO_PNG), ch => ch.charCodeAt(0))); c0.drawImage(lg, { x: M, y: H - 70, width: 26, height: 26 }); }
  catch(e){ c0.drawRectangle({ x: M, y: H - 64, width: 24, height: 17, borderColor: GOLD(), borderWidth: 0.9 }); }
  c0.drawText('IAL', { x: M + 34, y: H - 62, size: 13, font: F.b, color: GOLD() });
  c0.drawText('Revise', { x: M + 34 + F.b.widthOfTextAtSize('IAL ', 13), y: H - 62, size: 13, font: F.b, color: WHITE() });
  art(c0, W - 150, H - 196);
  /* tap-to-toggle pictures: each is a tick-box field whose two looks are drawings. They print as they are on screen, so paper shows the lamp or bulbs on only if the student switched them on */
  const toggles = [];
  const look = async (w, h, draw) => { const hp = out.addPage([w, h]); hp.drawRectangle({ x: 0, y: 0, width: 1, height: 1, opacity: 0, color: WHITE() }); draw(hp);
    const e = await out.embedPage(hp); out.removePage(out.getPageCount() - 1); return e; };
  const addToggle = (pg, x, y, w, h, name, tip, eOff, eOn) => {
    const ap = () => out.context.obj({ Off: eOff.ref, On: eOn.ref });
    const fld = out.context.register(out.context.obj({ Type: 'Annot', Subtype: 'Widget', FT: 'Btn', T: PDFString.of(name), TU: PDFString.of(tip),
      Rect: [x, y, x + w, y + h], F: 4, V: PDFName.of('Off'), AS: PDFName.of('Off'), P: pg.ref, AP: { N: ap(), D: ap() } }));
    const ex = pg.node.lookup(PDFName.of('Annots')); if (ex) ex.push(fld); else pg.node.set(PDFName.of('Annots'), out.context.obj([fld]));
    toggles.push(fld); };
  /* the desk lamp: the switch is a page link (which GoodNotes, Notability and every viewer follow) to a lit copy of this cover,
     added after the last page; on it the light falls on a note with the pack's size, time and where the mark schemes start */
  const LAMP = { ax: W - 150, ay: H - 196 };
  lampSwitch(c0, LAMP.ax, LAMP.ay, false, F.r);
  c0.drawText('Tap the switch', { x: LAMP.ax + 120 - F.r.widthOfTextAtSize('Tap the switch', 6.5), y: LAMP.ay - 12, size: 6.5, font: F.r, color: SOFT() });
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
  let bulbs = null, bulbN = 0;
  try { bulbs = [await look(18, 16, () => {}), await look(18, 16, hp => { hp.drawCircle({ x: 9, y: 8.4, size: 7.6, color: GOLD(), opacity: 0.28 });
    hp.drawCircle({ x: 9, y: 8.4, size: 4.4, color: GOLD(), borderColor: BROWN(), borderWidth: 0.6 }); hp.drawRectangle({ x: 6.8, y: 1.7, width: 4.4, height: 2.4, color: BROWN() }); })]; } catch(e){ diag.push('bulbs ' + (e && e.message)); }
  const X = { ses: M, q: M + 62, m: M + 92, sc: M + 160, lead: M + 200, pg: W - M - 74, ms: W - M - 40 };
  cpages.forEach((list, pi) => { const p = all[pi];
    const hy = pi === 0 ? C0 + 26 : TOPY;
    p.drawText(pi === 0 ? 'Contents' : 'Contents (continued)', { x: M, y: hy, size: pi === 0 ? 14 : 11, font: F.b, color: INK() });
    p.drawText('Page', { x: X.pg - 4, y: hy, size: 8, font: F.r, color: GREY() }); p.drawText('Mark scheme', { x: X.ms - 10, y: hy, size: 8, font: F.r, color: GREY() });
    for (const l of list){
      if (l.head){ p.drawText(fit(safe(l.head, F.b), F.b, 10, W - 2 * M), { x: M, y: l.y - 14, size: 10, font: F.b, color: BROWN() }); continue; }
      const x = l.x, cy = l.y - 12;
      p.drawCircle({ x: M - 16, y: cy + 4.4, size: 4.4, borderColor: GREY(), borderWidth: 0.7 }); p.drawRectangle({ x: M - 18.2, y: cy - 2.3, width: 4.4, height: 2.4, borderColor: GREY(), borderWidth: 0.6 });
      if (bulbs) addToggle(p, M - 25, cy - 4, 18, 16, 'done' + (++bulbN), 'Mark ' + short(x.ses) + ' Q' + x.q + ' as done', bulbs[0], bulbs[1]);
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

  if (toggles.length) out.catalog.set(PDFName.of('AcroForm'), out.context.obj({ Fields: toggles }));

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
  try {
    const { ax, ay } = LAMP, bx = ax - 12, by = ay - 18, bw = 150, bh = 118;
    const div = pagesOut.find(B => B.divider), msAt = div && div.page ? idx(div.page) : 0;
    const note = [inPdf.length + (inPdf.length === 1 ? ' question' : ' questions') + ' · ' + tot + (tot === 1 ? ' mark' : ' marks'), mins ? 'About ' + (mins >= 60 ? Math.floor(mins / 60) + ' h' + (mins % 60 ? ' ' + mins % 60 + ' min' : '') : mins + ' min') : '', msAt ? 'Mark schemes from p. ' + msAt : ''].filter(Boolean);
    const coverX = await out.embedPage(all[0]), lp = out.addPage([W, H]); lp.drawPage(coverX, { x: 0, y: 0 });
    const a0 = all[0].node.lookup(PDFName.of('Annots')), la = [];
    if (a0) for (let k = 0; k < a0.size(); k++){ const d = a0.lookup(k); if (d && d.get(PDFName.of('Subtype')) === PDFName.of('Link')) la.push(out.context.register(d.clone(out.context))); }
    if (la.length) lp.node.set(PDFName.of('Annots'), out.context.obj(la));
    lp.drawRectangle({ x: bx, y: by, width: bw, height: bh, color: NAVY() }); lampLight(lp, ax, ay); art(lp, ax, ay);
    const cx = ax - 9, cy = ay + 28, cw = 72, ch = 8 + note.length * 8.5;
    lp.drawRectangle({ x: cx, y: cy, width: cw, height: ch, color: L.PDFLib.rgb(1, 0.965, 0.87) });
    note.forEach((t, k) => { const f = k ? F.r : F.b, tx = safe(t, f), sz = Math.min(6, (cw - 8) * 6 / f.widthOfTextAtSize(tx, 6)); lp.drawText(tx, { x: cx + 4, y: cy + ch - 9 - k * 8.5, size: sz, font: f, color: NAVY() }); });
    lampSwitch(lp, ax, ay, true, F.r);
    lp.drawText('Tap to switch off', { x: ax + 120 - F.r.widthOfTextAtSize('Tap to switch off', 6.5), y: ay - 12, size: 6.5, font: F.r, color: SOFT() });
    goTo(all[0], bx, by, bw, bh, lp, H); goTo(lp, bx, by, bw, bh, all[0], H);
  } catch(e){ diag.push('lamp ' + (e && e.message)); }
  const bytes = await out.save({ useObjectStreams: true });
  for (const S of SRC.values()) if (S && S.pj) try { await S.pj.destroy(); } catch(e){}
  return { bytes, diag, included: inPdf.length, online: online.length, pages: N, marks: tot };
}
/* the site's lamp, open book and stars, as thin gold lines */
/* the IAL Revise app icon (A* lamp), 128 px */
const LOGO_PNG = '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';
/* the desk scene on the cover; mode 'on' adds the lamp's light. The switch is drawn only in the tap-to-toggle appearances */
function lampLight(p, x, y){
  p.drawSvgPath('M 100 -76 L 112 -70 L 74 -1 L 12 -1 Z', { x, y, color: L.PDFLib.rgb(1, 0.86, 0.5), opacity: 0.22, borderWidth: 0 });
  p.drawSvgPath('M 100 -76 L 112 -70 L 92 -1 L 40 -1 Z', { x, y, color: L.PDFLib.rgb(1, 0.9, 0.6), opacity: 0.22, borderWidth: 0 });
  [9, 6.5, 4].forEach((r, i) => p.drawCircle({ x: x + 106, y: y + 72.5, size: r, color: L.PDFLib.rgb(1, 0.9, 0.6), opacity: [0.18, 0.3, 0.9][i] }));
  p.drawSvgPath('M 100 -76 L 122 -92 L 112 -70 Z', { x, y, color: GOLD(), borderWidth: 0 });
  [[96, 82, 90, 86], [94, 72, 87, 72], [100, 62, 95, 57]].forEach(([a, b, c2, d]) => p.drawLine({ start: { x: x + a, y: y + b }, end: { x: x + c2, y: y + d }, thickness: 0.8, color: L.PDFLib.rgb(1, 0.9, 0.6) }));
}
function lampSwitch(p, x, y, on, font){
  const bg = on ? GOLD() : NAVY(), ed = on ? GOLD() : SOFT();
  [106, 116].forEach(cx => p.drawCircle({ x: x + cx, y: y + 5, size: 3.4, color: bg, borderColor: ed, borderWidth: 0.8 }));
  p.drawRectangle({ x: x + 106, y: y + 1.6, width: 10, height: 6.8, color: bg });
  p.drawLine({ start: { x: x + 106, y: y + 8.4 }, end: { x: x + 116, y: y + 8.4 }, thickness: 0.8, color: ed });
  p.drawLine({ start: { x: x + 106, y: y + 1.6 }, end: { x: x + 116, y: y + 1.6 }, thickness: 0.8, color: ed });
  p.drawCircle({ x: x + (on ? 116 : 106), y: y + 5, size: 2.4, color: on ? NAVY() : SOFT() });
}
function art(p, x, y){ const c = GOLD(), t = 1;
  const L2 = (a, b, c2, d) => p.drawLine({ start: { x: x + a, y: y + b }, end: { x: x + c2, y: y + d }, thickness: t, color: c });
  L2(0, 0, 120, 0);
  L2(6, 0, 6, 8); L2(6, 8, 44, 8); L2(44, 8, 44, 0); L2(10, 8, 10, 14); L2(10, 14, 40, 14); L2(40, 14, 40, 8);
  L2(60, 14, 74, 24); L2(74, 24, 88, 14); L2(60, 14, 88, 14);
  L2(96, 0, 78, 52); L2(78, 52, 108, 82); p.drawCircle({ x: x + 78, y: y + 52, size: 1.6, borderColor: c, borderWidth: t });
  L2(100, 76, 122, 92); L2(122, 92, 112, 70); L2(112, 70, 100, 76);
  [[20, 104], [62, 116], [132, 60], [-6, 70], [38, 78]].forEach(([a, b]) => p.drawCircle({ x: x + a, y: y + b, size: 1, color: c }));
}
