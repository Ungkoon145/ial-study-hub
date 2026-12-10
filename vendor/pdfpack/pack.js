/* IAL Revise: topic PDF packs.
   Builds one PDF in the student's own browser from the official question papers and mark schemes:
   a cover with contents, each chosen question (the parts of the page that belong to other questions are covered in white),
   then the mark-scheme rows for the same questions. Nothing is uploaded or stored on a server.
   Libraries: pdf-lib (MIT), @pdf-lib/fontkit (MIT), PDF.js (Apache 2.0); font: Atkinson Hyperlegible Next (OFL). */

let L = null;
export function setLibs(libs){ L = libs; }

const PAD = 5;
const GREY = () => L.PDFLib.rgb(0.42, 0.42, 0.45), INK = () => L.PDFLib.rgb(0.1, 0.1, 0.12), WHITE = () => L.PDFLib.rgb(1, 1, 1), LINE = () => L.PDFLib.rgb(0.82, 0.82, 0.85);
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
    return (ms ? 'Mark scheme · ' : '') + a.u + ' · ' + a.ses + ' · ' + (r.items.length > 1 ? 'Questions ' + a.q + '–' + z.q : 'Question ' + a.q) + (ms ? '' : ' · ' + m + ' mark' + (m === 1 ? '' : 's')); };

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

  /* layout: a question (or run) that fits inside part of one page is cut out and stacked with the next ones on a shared page,
     so short questions and mark-scheme rows don't each take a whole sheet. Longer ones keep their full pages, with the parts
     that belong to other questions covered. */
  const blocks = [];
  const addSegs = (list, divider) => {
    if (divider) blocks.push({ divider: true });
    let k = 0;
    while (k < list.length){ let j = k; while (j + 1 < list.length && list[j + 1].rid === list[k].rid) j++;
      const grp = list.slice(k, j + 1);
      for (const g of grp){ const P = await0(g); g.v = P.view; g.rot = P.rot; }
      const g = grp[0], v = g.v, lo = g.bottom !== null ? g.bottom : null, hi = g.top !== null ? g.top : null;
      if (grp.length === 1 && !g.rot && lo !== null && hi !== null && hi - lo > 20 && hi - lo < (v[3] - v[1]) * 0.62){
        blocks.push({ snip: true, g, lo, hi });
      } else grp.forEach(x => blocks.push({ page: true, g: x }));
      k = j + 1; }
  };
  const PG = new Map(); for (const g of segs.concat(msSegs)) PG.set(g, await page(g.S, g.i));
  const await0 = g => PG.get(g);
  addSegs(segs, false); if (msSegs.length) addSegs(msSegs, true);

  /* whole pages: the same source page used by neighbouring blocks is printed once, showing both */
  const pagesOut = [];
  for (const B of blocks){
    if (B.page){ const g = B.g, l = pagesOut[pagesOut.length - 1];
      g.vis = [[g.bottom !== null ? g.bottom : g.v[1], g.top !== null ? g.top : g.v[3]]];
      if (g.top !== null && g.hdr !== null && g.hdr !== undefined && g.hdr > g.top) g.vis.push([g.hdr, g.v[3]]);
      if (l && l.page && l.g.S === g.S && l.g.i === g.i){ l.g.vis.push(...g.vis); if (!l.tags.includes(g.tag)) l.tags.push(g.tag); g.into = l; continue; }
      B.tags = [g.tag]; pagesOut.push(B); }
    else pagesOut.push(B);
  }
  const bySrc = new Map();
  pagesOut.forEach((B, k) => { if (!B.page) return; if (!bySrc.has(B.g.S)) bySrc.set(B.g.S, []); bySrc.get(B.g.S).push(k); });
  const copied = new Array(pagesOut.length);
  const OCG = new Map(), OFF = new Set();
  const noteOCG = (S, pgs) => { if (!S.pl.catalog.has(L.PDFLib.PDFName.of('OCProperties'))) return; const offs = S._off || (S._off = offNames(S));
    const acc = new Map(), seen = new Set(); pgs.forEach(pg => collectOCGs(out, pg.node ? pg.node.Resources() : pg, acc, seen));
    for (const [key, g] of acc){ OCG.set(key, g.ref); const n = g.o.lookup(L.PDFLib.PDFName.of('Name')); if (n && offs.has(n.decodeText ? n.decodeText() : String(n))) OFF.add(key); } };
  for (const [S, ks] of bySrc){ stop(); const pgs = await out.copyPages(S.pl, ks.map(k => pagesOut[k].g.i - 1)); ks.forEach((k, j) => copied[k] = pgs[j]); noteOCG(S, pgs); }

  /* snippets are embedded as clipped page pieces */
  const snips = pagesOut.filter(B => B.snip);
  const bySrc2 = new Map(); snips.forEach(B => { if (!bySrc2.has(B.g.S)) bySrc2.set(B.g.S, []); bySrc2.get(B.g.S).push(B); });
  for (const [S, list] of bySrc2){ stop();
    const emb = await out.embedPages(list.map(B => S.pl.getPage(B.g.i - 1)), list.map(B => ({ left: B.g.v[0], bottom: B.lo - 2, right: B.g.v[2], top: B.hi + 2 })));
    list.forEach((B, j) => B.emb = emb[j]);
    if (S.pl.catalog.has(L.PDFLib.PDFName.of('OCProperties'))) list.forEach(B => { try { const res = B.emb.ref ? out.context.lookup(B.emb.ref) : null; if (res && res.dict) noteOCG(S, [res.dict.lookup(L.PDFLib.PDFName.of('Resources'))]); } catch(e){} });
  }

  const W0 = 595.28, H0 = 841.89, TOPM = 34, BOTM = 30, GAP = 14;
  let flow = null, fy = 0;
  const newFlow = () => { flow = out.addPage([W0, H0]); fy = H0 - TOPM; flow._tags = []; };
  for (let k = 0; k < pagesOut.length; k++){ const B = pagesOut[k];
    if (B.divider){ flow = null; const div = out.addPage([W0, H0]); B.at = out.getPageCount();
      div.drawText('Mark schemes', { x: 56, y: 760, size: 26, font: F.b, color: INK() });
      wrapText('Mark each question yourself, then enter your marks on this pack in IAL Revise so lost marks go to your mistake log and weak topics.', F.r, 11, 480).forEach((l, i) => div.drawText(l, { x: 56, y: 728 - i * 16, size: 11, font: F.r, color: GREY() }));
      continue; }
    if (B.snip){ const g = B.g, w = g.v[2] - g.v[0], h = B.hi - B.lo + 4, sc = Math.min(1, (W0 - 24) / w), hh = h * sc;
      if (!flow || fy - hh - 12 < BOTM){ if (flow) finishFlow(flow); newFlow(); }
      flow.drawText(fit(safe(g.tag, F.r), F.r, 7.5, W0 - 60), { x: 30, y: fy - 8, size: 7.5, font: F.r, color: GREY() });
      fy -= 12;
      flow.drawPage(B.emb, { x: (W0 - w * sc) / 2, y: fy - hh, width: w * sc, height: hh });
      fy -= hh + GAP; B.at = out.getPageCount(); g.at = B.at;
      if (fy - 60 > BOTM) flow.drawLine({ start: { x: 40, y: fy + GAP / 2 }, end: { x: W0 - 40, y: fy + GAP / 2 }, thickness: 0.5, color: LINE(), dashArray: [3, 3] });
      continue; }
    flow = null;
    const g = B.g, pg = copied[k]; try { pg.node.delete(L.PDFLib.PDFName.of('Annots')); } catch(e){}
    out.addPage(pg); B.at = out.getPageCount(); g.at = B.at;
    try { pg.node.wrapContentStreams(out.context.register(out.context.stream('q')), out.context.register(out.context.stream('Q'))); } catch(e){}
    const v = g.v;
    if (!g.rot){
      const iv = g.vis.map(([a, b]) => [Math.max(v[1], a), Math.min(v[3], b)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]), mg = [];
      for (const r of iv){ const l = mg[mg.length - 1]; if (l && r[0] <= l[1] + 1) l[1] = Math.max(l[1], r[1]); else mg.push(r.slice()); }
      let y = v[1];
      for (const [a, b] of mg){ if (a - y > 1) blank(pg, v, y, a, g.note, F); y = Math.max(y, b); }
      if (v[3] - y > 1) blank(pg, v, y, v[3], mg.length ? g.note : '', F);
      strip(pg, v, safe(B.tags.join('  |  '), F.r), F);
    }
  }
  function finishFlow(){}
  segs.forEach(g => { if (g.into) g.at = g.into.at; });
  msSegs.forEach(g => { if (g.into) g.at = g.into.at; });
  if (OCG.size){ const refs = [...OCG.values()];
    out.catalog.set(L.PDFLib.PDFName.of('OCProperties'), out.context.obj({ OCGs: refs, D: { Order: refs, OFF: refs.filter(r => OFF.has(r.toString())) } })); }
  inPdf.forEach(x => { x.pdfPage = segs[x.seg].at; if (x.mseg !== undefined) x.msPage = msSegs[x.mseg].at; });

  /* cover and contents, drawn last so the page numbers are known */
  prog({ stage: 'cover', done: 0, total: 1 });
  const W = 595.28, H = 841.89, M = 48, rowH = 17;
  const rows = inPdf.map((x, i) => ({ x, i }));
  const firstRows = 24, perPage = 42;
  const coverPages = 1 + Math.max(0, Math.ceil((rows.length - firstRows) / perPage)) + (online.length ? 1 : 0);
  inPdf.forEach(x => { x.pdfPage += coverPages; if (x.msPage) x.msPage += coverPages; });
  const pages = []; for (let i = 0; i < coverPages; i++) pages.push(out.insertPage(i, [W, H]));
  let pg = pages[0], y = H - M;
  pg.drawText(safe(spec.title, F.b), { x: M, y: y - 22, size: 22, font: F.b, color: INK() }); y -= 34;
  wrapText(safe(spec.subtitle, F.r), F.r, 11, W - 2 * M).forEach(l => { pg.drawText(l, { x: M, y: y - 12, size: 11, font: F.r, color: GREY() }); y -= 15; });
  y -= 6;
  const tot = inPdf.reduce((a, x) => a + x.m, 0), mins = spec.minsPerMark ? Math.round(tot * spec.minsPerMark / 5) * 5 : 0;
  const facts = [[String(inPdf.length), 'questions'], [String(tot), 'marks'], [mins ? (mins >= 60 ? Math.floor(mins / 60) + ' h ' + (mins % 60 ? mins % 60 + ' min' : '') : mins + ' min') : '–', 'suggested time']];
  facts.forEach(([a, b], i) => { const fx = M + i * 150; pg.drawText(a.trim(), { x: fx, y: y - 22, size: 20, font: F.b, color: INK() }); pg.drawText(b, { x: fx, y: y - 36, size: 9, font: F.r, color: GREY() }); });
  y -= 54;
  wrapText(safe('Topics: ' + spec.topics.join('; '), F.r), F.r, 10, W - 2 * M).forEach(l => { pg.drawText(l, { x: M, y: y - 10, size: 10, font: F.r, color: INK() }); y -= 14; });
  y -= 10;
  const cols = [[M, 'Paper'], [M + 150, 'Q'], [M + 182, 'Marks'], [M + 222, 'Topic'], [W - M - 118, 'Page'], [W - M - 80, 'Mark scheme']];
  const head = (p, yy) => { cols.forEach(([cx, t]) => p.drawText(t, { x: cx, y: yy, size: 8.5, font: F.b, color: GREY() })); p.drawLine({ start: { x: M, y: yy - 5 }, end: { x: W - M, y: yy - 5 }, thickness: 0.6, color: LINE() }); };
  head(pg, y - 10); y -= 28;
  let pi = 0, onPage = 0;
  for (const r of rows){
    const lim = pi === 0 ? firstRows : perPage;
    if (onPage >= lim){ pi++; pg = pages[pi]; y = H - M; head(pg, y - 10); y -= 28; onPage = 0; }
    const x = r.x, cy = y;
    pg.drawText(safe(x.ses, F.r), { x: cols[0][0], y: cy, size: 9.5, font: F.r, color: INK() });
    pg.drawText('Q' + x.q, { x: cols[1][0], y: cy, size: 9.5, font: F.b, color: INK() });
    pg.drawText(String(x.m), { x: cols[2][0], y: cy, size: 9.5, font: F.r, color: INK() });
    if (x.m === 1 && spec.mcq){ ['A', 'B', 'C', 'D'].forEach((c, j) => { const bx = cols[3][0] + j * 16; pg.drawRectangle({ x: bx, y: cy - 2.5, width: 11, height: 11, borderColor: LINE(), borderWidth: 0.7 }); pg.drawText(c, { x: bx + 2.6, y: cy, size: 7, font: F.r, color: GREY() }); });
      pg.drawText(fit(safe(x.topic, F.r), F.r, 8.5, cols[4][0] - cols[3][0] - 76), { x: cols[3][0] + 68, y: cy, size: 8.5, font: F.r, color: GREY() }); }
    else pg.drawText(fit(safe(x.topic, F.r), F.r, 9, cols[4][0] - cols[3][0] - 8), { x: cols[3][0], y: cy, size: 9, font: F.r, color: INK() });
    pg.drawText(String(x.pdfPage), { x: cols[4][0], y: cy, size: 9.5, font: F.r, color: INK() });
    pg.drawText(x.msPage ? String(x.msPage) : 'online', { x: cols[5][0], y: cy, size: 9.5, font: F.r, color: x.msPage ? INK() : GREY() });
    if (x.msOnline && x.ms) addLink(out, pg, cols[5][0], cy - 3, 40, 13, x.mp ? x.ms + '#page=' + x.mp : x.ms);
    y -= rowH; onPage++;
  }
  { const note = 'For your own revision. Please don’t share or upload this PDF. Questions and mark schemes © Pearson Education Ltd.';
    const nw = F.r.widthOfTextAtSize(safe(note, F.r), 8); pages[0].drawText(safe(note, F.r), { x: (W - nw) / 2, y: 22, size: 8, font: F.r, color: GREY() }); }
  if (online.length){
    pg = pages[coverPages - 1]; y = H - M;
    pg.drawText('Not included: open these online', { x: M, y: y - 16, size: 15, font: F.b, color: INK() }); y -= 30;
    wrapText('These papers are on websites that don’t let other sites fetch their files, so they couldn’t be added to this PDF. Tap a row to open the question at its page.', F.r, 9.5, W - 2 * M).forEach(l => { pg.drawText(l, { x: M, y: y - 10, size: 9.5, font: F.r, color: GREY() }); y -= 13; });
    y -= 10;
    for (const x of online.slice(0, 40)){
      const t = safe(x.ses + '  ·  Q' + x.q + '  ·  ' + x.m + ' mark' + (x.m === 1 ? '' : 's') + '  ·  ' + x.topic, F.r);
      pg.drawText(fit(t, F.r, 9.5, W - 2 * M - 70), { x: M, y: y - 10, size: 9.5, font: F.r, color: INK() });
      pg.drawText('Question', { x: W - M - 100, y: y - 10, size: 9, font: F.b, color: rgb(0.1, 0.35, 0.75) }); addLink(out, pg, W - M - 102, y - 13, 46, 14, x.qp + '#page=' + x.p);
      if (x.ms){ pg.drawText('Mark scheme', { x: W - M - 50, y: y - 10, size: 9, font: F.b, color: rgb(0.1, 0.35, 0.75) }); addLink(out, pg, W - M - 52, y - 13, 56, 14, x.mp ? x.ms + '#page=' + x.mp : x.ms); }
      y -= 16;
    }
  }
  /* footer on the first cover page */
  const f0 = pages[0];
  const foot = wrapText(safe(spec.credit, F.r), F.r, 7.5, W - 2 * M);
  foot.forEach((l, i) => f0.drawText(l, { x: M, y: 30 + (foot.length - 1 - i) * 10, size: 7.5, font: F.r, color: GREY() }));
  pages.forEach((p, i) => { if (i) p.drawText('Contents (continued)', { x: M, y: 24, size: 7.5, font: F.r, color: GREY() }); });

  prog({ stage: 'save', done: 0, total: 1 });
  const bytes = await out.save({ useObjectStreams: true });
  for (const S of SRC.values()) if (S && S.pj) try { await S.pj.destroy(); } catch(e){}
  return { bytes, diag, included: inPdf.length, online: online.length, pages: out.getPageCount(), marks: tot };
}
