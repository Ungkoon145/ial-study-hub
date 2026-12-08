/* IAL Revise · Classroom
   Invite-only classes: the owner shares a code, people ask to join, the owner (or a helper) approves them.
   Members play the class's question sets on their own (points, daily streak, weekly leaderboard, badges)
   or together in a live quiz the host runs. Everything lives in Firestore under classes/{id}; the security
   rules (firestore-classes.rules) let only members read it and only the owner and helpers change content.
   Loaded on demand when the Class tab opens. */
const CL = { idx: null, list: [], cid: null, cls: null, sets: [], scores: [], live: null, ans: [], un: [], tab: 'play', err: '', busy: false, join: null, solo: null, edit: null, lv: null };
const CL_TABS = [['play', 'Play', 'เล่น'], ['board', 'Leaderboard', 'อันดับ'], ['prog', 'Stars', 'ดาว'], ['people', 'People', 'สมาชิก']];
const CL_COL = ['#d9604a', '#1f8a70', '#5b4bb7', '#c58a12'];
const CL_SHP = ['▲', '◆', '●', '■'];
const CL_BADGES = { first: ['First set played', 'เล่นชุดแรก'], perfect: ['Perfect score', 'ได้คะแนนเต็ม'], streak3: ['3-day streak', 'ต่อเนื่อง 3 วัน'], streak7: ['7-day streak', 'ต่อเนื่อง 7 วัน'], live1: ['Won a live quiz', 'ชนะควิซสด'], pts500: ['500 points', '500 คะแนน'], pts2000: ['2,000 points', '2,000 คะแนน'] };
function clL(a, b){ return typeof uL === 'function' ? uL(a, b) : a; }
function clMe(){ return FB.user ? FB.user.uid : null; }
function clName(){ return String((typeof prof === 'function' && prof().name) || (FB.user && FB.user.displayName) || 'Student').trim().slice(0, 40) || 'Student'; }
function clF(){ return FB.F; }
function clRef(...p){ return FB.F.doc(FB.fs, ...p); }
function clWeek(){ const d = new Date(todayStr() + 'T12:00:00'); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d.toISOString().slice(0, 10); }
function clCode(n){ const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; const r = crypto.getRandomValues(new Uint32Array(n)); for (let i = 0; i < n; i++) s += a[r[i] % a.length]; return s; }
function clErr(e){ const c = String(e && e.code || e && e.message || e || ''); return /permission/i.test(c) ? clL('You don’t have access to that. The class rules may not be set up yet, or you aren’t a member.', 'คุณไม่มีสิทธิ์เข้าถึง กฎของห้องเรียนอาจยังไม่ได้ตั้งค่า หรือคุณยังไม่ได้เป็นสมาชิก') : /unavailable|network/i.test(c) ? clL('You seem to be offline. Try again when you’re connected.', 'ดูเหมือนออฟไลน์อยู่ ลองใหม่เมื่อเชื่อมต่อแล้ว') : clL('Something went wrong. Try again.', 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง'); }
function clStop(){ CL.un.forEach(f => { try { f(); } catch(e){} }); CL.un = []; }
function clRole(c){ c = c || CL.cls; const m = c && c.m && c.m[clMe()]; return m ? m.r : null; }
function clHost(c){ return ['owner', 'host'].includes(clRole(c)); }

/* ---------- my classes (an index each user keeps for themselves) ---------- */
async function clLoadIdx(){
  const F = clF(), me = clMe(); if (!me) return;
  try {
    const s = await F.getDoc(clRef('cidx', me)); CL.idx = s.exists() ? (s.data().c || {}) : {};
    const out = [];
    await Promise.all(Object.keys(CL.idx).map(async cid => {
      const e = CL.idx[cid];
      try { const d = await F.getDoc(clRef('classes', cid)); if (d.exists() && d.data().m && d.data().m[me]){ out.push({ cid, ...d.data(), st: 'in' }); if (e.st !== 'in'){ e.st = 'in'; F.setDoc(clRef('cidx', me), { c: { [cid]: { n: d.data().n, st: 'in' } } }, { merge: true }); } } else out.push({ cid, n: e.n, st: e.st === 'in' ? 'gone' : 'wait' }); }
      catch(err){ out.push({ cid, n: e.n, st: e.st === 'in' ? 'gone' : 'wait' }); }
    }));
    try { const ins = out.filter(x => x.st === 'in').map(x => x.cid); if (JSON.stringify(ins) !== JSON.stringify(state.clIn || [])){ state.clIn = ins; commitQuiet(); } } catch(e){}
    CL.list = out.sort((a, b) => (a.st === 'in' ? 0 : 1) - (b.st === 'in' ? 0 : 1) || String(a.n).localeCompare(String(b.n)));
  } catch(e){ CL.err = clErr(e); CL.idx = {}; }
  if (route() === 'class') render();
}
async function clIdxSet(cid, v){ const F = clF(), me = clMe(); if (v) await F.setDoc(clRef('cidx', me), { c: { [cid]: v } }, { merge: true }); else await F.updateDoc(clRef('cidx', me), new F.FieldPath('c', cid), F.deleteField()); }

async function clCreate(name){
  const F = clF(), me = clMe(), cid = clCode(20).toLowerCase(), code = clCode(8), n = clName();
  await F.setDoc(clRef('classes', cid), { n: name, o: me, on: n, code, at: Date.now(), m: { [me]: { r: 'owner', n } }, pend: {} });
  await F.setDoc(clRef('cinv', code), { c: cid, n: name, o: me, on: n });
  await clIdxSet(cid, { n: name, st: 'in' });
  return cid;
}
async function clLookup(code){ const s = await clF().getDoc(clRef('cinv', code)); return s.exists() ? s.data() : null; }
async function clRequest(inv){ const F = clF(), me = clMe(); await F.updateDoc(clRef('classes', inv.c), new F.FieldPath('pend', me), { n: clName(), at: Date.now() }); await clIdxSet(inv.c, { n: inv.n, st: 'wait' }); }

/* ---------- open one class: watch the class, its sets, scores and live quiz ---------- */
function clOpen(cid){
  clStop(); CL.repOn = 0; CL.reps = []; CL.goal = null; CL.br = null; CL.fixq = null; CL.goalEd = 0; CL.cid = cid; CL.cls = null; CL.sets = []; CL.scores = []; CL.live = null; CL.ans = []; CL.tab = 'play'; CL.solo = null; CL.edit = null; CL.mng = null; CL.err = '';
  const F = clF(), fs = FB.fs, rr = () => { if (route() === 'class') render(); };
  CL.un.push(F.onSnapshot(clRef('classes', cid), s => { CL.cls = s.exists() ? s.data() : null; if (CL.cls && CL.cls.m && CL.cls.m[clMe()] && clHost() && !CL.repOn){ CL.repOn = 1; CL.un.push(F.onSnapshot(F.collection(fs, 'classes', cid, 'reps'), r => { CL.reps = r.docs.map(d => ({ id: d.id, ...d.data() })); rr(); }, () => {})); } if (CL.cls && !CL.cls.m[clMe()]) { CL.cls = null; CL.err = clL('You’re no longer in this class.', 'คุณไม่ได้อยู่ในห้องเรียนนี้แล้ว'); } rr(); }, e => { CL.err = clErr(e); rr(); }));
  CL.un.push(F.onSnapshot(F.collection(fs, 'classes', cid, 'sets'), s => { const all = s.docs.map(d => ({ id: d.id, ...d.data() })); CL.goal = all.find(x => x.id === '_goal') || null; CL.sets = all.filter(x => x.id !== '_goal').sort((a, b) => String(a.g || '~').localeCompare(String(b.g || '~'), undefined, { numeric: true }) || ({ rc: 0, laq: 1, qf: 2 }[a.k] ?? 3) - ({ rc: 0, laq: 1, qf: 2 }[b.k] ?? 3) || (a.at || 0) - (b.at || 0)); rr(); }, () => {}));
  CL.qst = {}; CL.un.push(F.onSnapshot(F.collection(fs, 'classes', cid, 'qstat'), s => { CL.qst = {}; s.docs.forEach(d => { CL.qst[d.id] = d.data(); }); }, () => {}));
  CL.un.push(F.onSnapshot(F.collection(fs, 'classes', cid, 'scores'), s => { CL.scores = s.docs.map(d => ({ id: d.id, ...d.data() })); rr(); }, () => {}));
  CL.un.push(F.onSnapshot(clRef('classes', cid, 'live', 'now'), s => { const was = CL.live && CL.live.qi; const pst = CL.live && CL.live.st; CL.live = s.exists() ? s.data() : null; if (CL.lv && CL.live && CL.live.st === 'rev' && pst === 'q') clSfx('reveal'); if (CL.live && CL.lv && (CL.lv.rid !== CL.live.rid || CL.live.qi !== was)) { if (CL.lv.rid !== CL.live.rid) CL.lv = null; else { CL.lv.pick = null; CL.lv.shown = Date.now(); } } rr(); }, () => {}));
  CL.un.push(F.onSnapshot(F.collection(fs, 'classes', cid, 'live', 'now', 'ans'), s => { CL.ans = s.docs.map(d => ({ id: d.id, ...d.data() })); rr(); }, () => {}));
  render();
}
function clMyScore(){ return CL.scores.find(x => x.id === clMe()) || { pts: 0, wk: {}, st: 0, last: '', b: [], best: {} }; }

/* ---------- points: practice and live results go into the member's own score doc ---------- */
async function clAddPoints(add, extra){
  const F = clF(), me = clMe(), cur = clMyScore(), wk = clWeek(), t = todayStr();
  const y = (() => { const d = new Date(t + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); })();
  const st = cur.last === t ? (cur.st || 1) : cur.last === y ? (cur.st || 0) + 1 : 1;
  const pts = (cur.pts || 0) + add, wkp = Object.assign({}, cur.wk || {}); wkp[wk] = (wkp[wk] || 0) + add;
  Object.keys(wkp).sort().slice(0, -8).forEach(k => delete wkp[k]);
  const b = new Set(cur.b || []); if (st >= 3) b.add('streak3'); if (st >= 7) b.add('streak7'); if (pts >= 500) b.add('pts500'); if (pts >= 2000) b.add('pts2000'); (extra && extra.b || []).forEach(x => b.add(x));
  const best = Object.assign({}, cur.best || {}); if (extra && extra.sid != null) best[extra.sid] = Math.max(best[extra.sid] || 0, extra.pct || 0); if (extra && extra.set) Object.assign(best, extra.set); Object.keys(best).filter(k => /^w_\d{4}-/.test(k)).sort().slice(0, -5).forEach(k => delete best[k]);
  const nb = [...b].filter(x => !(cur.b || []).includes(x));
  await F.setDoc(clRef('classes', CL.cid, 'scores', me), { n: clName(), pts, wk: wkp, st, last: t, b: [...b], best });
  return { st, nb };
}

/* ---------- question sets: written in a simple text format ----------
   Q: question            (use $…$ for maths)
   - wrong answer
   * right answer         (exactly one per question)
   E: explanation         (optional)
   Leave a blank line between questions. */
function clParse(txt){
  const out = [], errs = []; let q = null;
  const push = () => { if (!q) return; if (q.m.length && !q.a.length){ out.push({ q: q.q, m: q.m.slice(0, 12), e: q.e || '' }); q = null; return; } if (q.m.length && q.a.length) errs.push(clL('“' + q.q.slice(0, 40) + '” mixes + mark points with answer choices; use one or the other.', '“' + q.q.slice(0, 40) + '” ใช้ทั้งจุดให้คะแนน + และตัวเลือกคำตอบ ให้ใช้อย่างใดอย่างหนึ่ง')); else if (q.a.length < 2) errs.push(clL('“' + q.q.slice(0, 40) + '” needs at least two answers.', '“' + q.q.slice(0, 40) + '” ต้องมีคำตอบอย่างน้อย 2 ข้อ')); else if (q.c < 0) errs.push(clL('“' + q.q.slice(0, 40) + '” needs one answer marked with *.', '“' + q.q.slice(0, 40) + '” ต้องมีคำตอบที่ถูก 1 ข้อ ทำเครื่องหมาย *')); else if (q.a.length > 4) errs.push(clL('“' + q.q.slice(0, 40) + '” has more than four answers.', '“' + q.q.slice(0, 40) + '” มีคำตอบเกิน 4 ข้อ')); else { delete q.m; out.push(q); } q = null; };
  String(txt || '').replace(/\r/g, '').split('\n').forEach(raw => {
    const l = raw.trim(); if (!l){ return; }
    let m;
    if ((m = /^q\s*[:.)]\s*(.+)$/i.exec(l)) || (m = /^\d+\s*[.)]\s*(.+)$/.exec(l))){ push(); q = { q: m[1].slice(0, 600), a: [], m: [], c: -1, e: '' }; }
    else if (q && (m = /^\+\s*(.+)$/.exec(l))) q.m.push(m[1].slice(0, 300));
    else if (q && (m = /^\*\s*(.+)$/.exec(l))){ if (q.c >= 0) errs.push(clL('“' + q.q.slice(0, 40) + '” has more than one answer marked *.', '“' + q.q.slice(0, 40) + '” มีคำตอบที่ทำเครื่องหมาย * มากกว่า 1 ข้อ')); q.c = q.a.length; q.a.push(m[1].slice(0, 240)); }
    else if (q && (m = /^[-–•]\s*(.+)$/.exec(l))) q.a.push(m[1].slice(0, 240));
    else if (q && (m = /^e\s*[:.)]\s*(.+)$/i.exec(l))) q.e = m[1].slice(0, 600);
    else if (q && !q.a.length && !q.m.length) q.q += ' ' + l.slice(0, 300);
    else if (q && q.e) q.e += ' ' + l.slice(0, 300);
  });
  push();
  return { qs: out.slice(0, 60), errs };
}
function clUnparse(qs){ return (qs || []).map(q => 'Q: ' + q.q + '\n' + ((Array.isArray(q.m) && q.m.length > 0) ? q.m.map(x => '+ ' + x).join('\n') : q.a.map((a, i) => (i === q.c ? '* ' : '- ') + a).join('\n')) + (q.e ? '\nE: ' + q.e : '')).join('\n\n'); }
function clMcq(s){ return (s && s.qs || []).filter(q => Array.isArray(q.a) && q.a.length >= 2); }
function clRecallN(s){ return (s && s.qs || []).filter(q => (Array.isArray(q.m) && q.m.length > 0)).length; }
function clShuffle(a){ a = a.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------- views ---------- */
function viewClass(){
  const H = (t, sub) => '<div><h1>' + t + '</h1>' + (sub ? '<p class="muted" style="margin:4px 0 0">' + sub + '</p>' : '') + '</div>';
  if (!(typeof ACCT !== 'undefined' && ACCT)) return '<div class="stack">' + H(clL('Classroom', 'ห้องเรียน')) + '<div class="card stack"><p style="margin:0">' + clL('Classrooms work on the main IAL Revise site, where you sign in.', 'ห้องเรียนใช้งานได้บนเว็บไซต์หลักของ IAL Revise ที่มีการลงชื่อเข้าใช้') + '</p><div class="row"><a class="btn primary" href="https://ungkoon145.github.io/ial-study-hub/#class" target="_blank" rel="noopener">' + clL('Open the main site', 'เปิดเว็บไซต์หลัก') + '</a></div></div></div>';
  if (!FB.user) return '<div class="stack">' + H(clL('Classroom', 'ห้องเรียน'), clL('Private classes for your study group or a teacher’s class: play quizzes together, keep a streak, top the weekly leaderboard.', 'ห้องเรียนส่วนตัวสำหรับกลุ่มติวหรือชั้นเรียนของครู เล่นควิซด้วยกัน รักษาสถิติต่อเนื่อง และขึ้นอันดับประจำสัปดาห์')) +
    '<div class="card stack"><p style="margin:0">' + clL('Classrooms need an account so the owner can let you in.', 'ห้องเรียนต้องใช้บัญชีเพื่อให้เจ้าของห้องอนุญาตให้คุณเข้า') + '</p><div class="row" style="gap:8px;flex-wrap:wrap">' + (typeof gButton === 'function' ? gButton(clL('Sign in with Google', 'ลงชื่อเข้าใช้ด้วย Google')) : '') + '<button class="btn ghost" data-act="fb-gate">' + clL('Other ways to sign in', 'วิธีอื่นในการลงชื่อเข้าใช้') + '</button></div></div></div>';
  if (window.CL_GO){ const J = window.CL_GO; window.CL_GO = null; if (J.cid){ if (CL.cid !== J.cid){ clStop(); clOpen(J.cid); } CL.tab = 'play'; CL.pre = null; CL.solo = null; CL.prac = false; CL.mng = null; if (J.gid) CL.gid = J.gid; setTimeout(() => window.scrollTo({ top: 0 }), 0); } }
  if (CL.idx != null && !CL.wat) setTimeout(clWatch, 0);
  if (CL.cid) return clViewClass();
  if (CL.idx == null){ clLoadIdx(); return '<div class="stack">' + H(clL('Classroom', 'ห้องเรียน')) + '<div class="card"><p class="muted" style="margin:0">' + clL('Loading your classes…', 'กำลังโหลดห้องเรียน…') + '</p></div></div>'; }
  return clViewList();
}
function clViewList(){
  const J = CL.join || {};
  const list = CL.list.length ? '<ul class="cl-list">' + CL.list.map(c => '<li>' + (c.st === 'in' ? '<button type="button" class="cl-row" data-act="cl-open" data-v="' + c.cid + '"><span class="cl-av" style="--c:' + CL_COL[c.cid.charCodeAt(0) % 4] + '">' + esc(String(c.n || '?').slice(0, 1).toUpperCase()) + '</span><span class="grow"><b>' + esc(c.n) + '</b><span class="small muted">' + (c.m ? Object.keys(c.m).length + ' ' + clL(Object.keys(c.m).length === 1 ? 'member' : 'members', 'สมาชิก') : '') + (c.o === clMe() ? ' · ' + clL('you own it', 'คุณเป็นเจ้าของ') : '') + '</span></span><span aria-hidden="true">›</span></button>'
      : '<div class="cl-row off"><span class="cl-av">…</span><span class="grow"><b>' + esc(c.n) + '</b><span class="small muted">' + (c.st === 'wait' ? clL('Waiting for the owner to let you in', 'รอเจ้าของห้องอนุญาต') : clL('You’re no longer a member', 'คุณไม่ได้เป็นสมาชิกแล้ว')) + '</span></span><button type="button" class="linkbtn small" data-act="cl-forget" data-v="' + c.cid + '">' + (c.st === 'wait' ? clL('Cancel', 'ยกเลิก') : clL('Remove', 'นำออก')) + '</button></div>') + '</li>').join('') + '</ul>'
    : '<p class="muted" style="margin:0">' + clL('You’re not in a class yet. Join one with a code, or start your own.', 'คุณยังไม่ได้อยู่ในห้องเรียน เข้าร่วมด้วยรหัส หรือสร้างห้องของคุณเอง') + '</p>';
  return '<div class="stack cl-v"><div class="cl-hero"><h1>' + clL('Classroom', 'ห้องเรียน') + '</h1><p class="muted" style="margin:4px 0 0">' + clL('Private classes: only people the owner lets in can see them.', 'ห้องเรียนส่วนตัว เฉพาะคนที่เจ้าของอนุญาตเท่านั้นที่เห็นได้') + '</p></div>' +
    (CL.err ? '<p class="small cl-errl">' + esc(CL.err) + '</p>' : '') +
    '<section class="card stack"><h2 style="margin:0">' + clL('Your classes', 'ห้องเรียนของคุณ') + '</h2>' + list + '</section>' +
    '<div class="cl-two"><section class="card stack"><h2 style="margin:0">' + clL('Join a class', 'เข้าร่วมห้องเรียน') + '</h2>' +
      (J.inv ? '<p style="margin:0"><b>' + esc(J.inv.n) + '</b><br><span class="small muted">' + clL('Owner: ', 'เจ้าของ: ') + esc(J.inv.on || '') + '</span></p><p class="small muted" style="margin:0">' + clL('The owner sees your name and decides whether to let you in.', 'เจ้าของห้องจะเห็นชื่อของคุณและตัดสินใจว่าจะให้เข้าหรือไม่') + '</p><div class="row" style="gap:8px"><button class="btn primary" type="button" data-act="cl-request">' + clL('Ask to join', 'ขอเข้าร่วม') + '</button><button class="btn" type="button" data-act="cl-join-x">' + clL('Cancel', 'ยกเลิก') + '</button></div>'
        : '<form class="row" data-form="cl-join" style="gap:8px;flex-wrap:wrap"><input id="cl-code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="' + clL('8-letter code', 'รหัส 8 ตัว') + '" aria-label="' + clL('Class code', 'รหัสห้องเรียน') + '" style="flex:1;min-width:140px;text-transform:uppercase;letter-spacing:.12em" value="' + esc(J.code || '') + '"><button class="btn primary" type="submit"' + (CL.busy ? ' disabled' : '') + '>' + clL('Find class', 'ค้นหาห้อง') + '</button></form>' + (J.msg ? '<p class="small cl-errl" style="margin:0">' + esc(J.msg) + '</p>' : '')) + '</section>' +
    '<section class="card stack"><h2 style="margin:0">' + clL('Start a class', 'สร้างห้องเรียน') + '</h2><p class="small muted" style="margin:0">' + clL('You get a code to share. You approve everyone who asks to join, and you can make friends helpers who add questions with you.', 'คุณจะได้รหัสไว้แชร์ คุณอนุมัติทุกคนที่ขอเข้า และตั้งเพื่อนเป็นผู้ช่วยเพื่อเพิ่มคำถามด้วยกันได้') + '</p>' +
      '<form class="row" data-form="cl-create" style="gap:8px;flex-wrap:wrap"><input id="cl-name" maxlength="40" required placeholder="' + clL('e.g. Year 12 Further Maths', 'เช่น Year 12 Further Maths') + '" aria-label="' + clL('Class name', 'ชื่อห้องเรียน') + '" style="flex:1;min-width:160px"><button class="btn" type="submit"' + (CL.busy ? ' disabled' : '') + '>' + clL('Create', 'สร้าง') + '</button></form></section></div></div>';
}
function clViewClass(){
  const c = CL.cls;
  if (!c) return '<div class="stack cl-v"><button type="button" class="linkbtn" data-act="cl-back">‹ ' + clL('All classes', 'ห้องเรียนทั้งหมด') + '</button><div class="card"><p class="muted" style="margin:0">' + esc(CL.err || clL('Opening class…', 'กำลังเปิดห้องเรียน…')) + '</p></div></div>';
  if (CL.solo) return clViewSolo();
  if (CL.pre) return clViewPre();
  if (CL.br) return clViewBridge();
  if (CL.live && CL.live.st !== 'off' && (CL.lv || clHost())) return clViewLive();
  const host = clHost(), pend = Object.keys(c.pend || {}), mem = Object.keys(c.m || {}).length, me = clMyScore();
  const liveBan = CL.live && CL.live.st && CL.live.st !== 'off' && CL.live.st !== 'end' ? '<button type="button" class="cl-liveban" data-act="cl-live-join"><span class="cl-dot"></span><span class="grow"><b>' + clL('Live quiz now', 'ควิซสดกำลังเล่น') + '</b><span class="small">' + esc(CL.live.title || '') + '</span></span><span class="btn sm primary">' + clL('Join', 'เข้าร่วม') + '</span></button>' : '';
  if (CL.tab === 'prog' && !host) CL.tab = 'play'; const body = CL.tab === 'board' ? clViewBoard() : CL.tab === 'people' ? clViewPeople() : CL.tab === 'prog' ? clViewProg() : clViewPlay();
  return '<div class="stack cl-v"><button type="button" class="linkbtn small" data-act="cl-back" style="align-self:flex-start">‹ ' + clL('All classes', 'ห้องเรียนทั้งหมด') + '</button>' +
    '<header class="cl-head"><div class="grow"><h1>' + esc(c.n) + '</h1><p class="small muted" style="margin:2px 0 0">' + mem + ' ' + clL(mem === 1 ? 'member' : 'members', 'สมาชิก') + ' · ' + clL('owner ', 'เจ้าของ ') + esc(c.on || '') + '</p></div>' +
      '<div class="cl-me"><div><b>' + (me.pts || 0).toLocaleString() + '</b><span>' + clL('points', 'คะแนน') + '</span></div><div><b>' + (me.last === todayStr() || me.last === clYest() ? me.st || 0 : 0) + '🔥</b><span>' + clL('day streak', 'วันต่อเนื่อง') + '</span></div></div></header>' +
    liveBan + '<nav class="uni-tabs" aria-label="' + clL('Class sections', 'ส่วนของห้องเรียน') + '">' + CL_TABS.filter(t => t[0] !== 'prog' || host).map(t => '<a href="#class" data-act="cl-tab" data-v="' + t[0] + '"' + (CL.tab === t[0] ? ' aria-current="page"' : '') + '>' + esc(clL(t[1], t[2])) + (t[0] === 'people' && host && pend.length ? ' <span class="cl-badge">' + pend.length + '</span>' : '') + '</a>').join('') + '</nav>' + body + '</div>';
}
function clYest(){ const d = new Date(todayStr() + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); }
function clViewPlay(){
  const host = clHost(), me = clMyScore();
  if (CL.edit) return clViewEdit();
  if (CL.imp) return clViewImport();
  if (CL.fixq && host) return clViewFixQ();
  if (CL.mng && host) return clViewManage();
  const vis = CL.sets.filter(x => host || !x.h), games = vis.filter(x => x.k === 'game'), plain = vis.filter(x => x.k !== 'game');
  if (games.length && !CL.prac) return clViewGame(games);
  const tf = CL.tf || 'all', kf = CL.kf || 'all', tags = [...new Set(plain.map(x => x.g).filter(Boolean))], kinds = [...new Set(plain.map(x => x.k || 'own'))];
  const list = plain.filter(x => (tf === 'all' || x.g === tf) && (kf === 'all' || (x.k || 'own') === kf));
  const KN = { rc: clL('Written', 'เขียนตอบ'), qf: clL('Quick-fire', 'ปรนัย'), laq: clL('Long answers', 'คำถามยาว'), own: clL('Other', 'อื่น ๆ') };
  const sets = list.length ? '<ul class="cl-sets">' + list.map((s, i) => { const b = (me.best || {})[s.id], mc = clMcq(s).length, rc = clRecallN(s);
      return '<li class="card cl-set" style="--c:' + CL_COL[(s.k === 'qf' ? 1 : i) % 4] + '"><div class="grow"><h3>' + esc(s.t) + (s.h ? ' <span class="pill">' + clL('Hidden', 'ซ่อนอยู่') + '</span>' : '') + '</h3><p class="small muted" style="margin:2px 0 0">' + (s.qs || []).length + ' ' + clL('questions', 'ข้อ') + ' · ' + (rc && mc ? clL('mixed', 'ผสม') : rc ? clL('written answers', 'เขียนตอบ') : clL('quick-fire', 'ปรนัย')) + (b != null ? ' · ' + clL('your best ', 'ดีที่สุด ') + b + '%' : '') + '</p></div>' +
        '<div class="cl-setb"><button type="button" class="btn primary" data-act="cl-solo" data-v="' + s.id + '">' + clL('Play', 'เล่น') + '</button>' + (host && mc ? '<button type="button" class="btn" data-act="cl-live-start" data-v="' + s.id + '">' + clL('Live quiz', 'ควิซสด') + '</button>' : '') + (host ? '<button type="button" class="linkbtn small" data-act="cl-edit" data-v="' + s.id + '">' + clL('Edit', 'แก้ไข') + '</button>' : '') + '</div></li>'; }).join('') + '</ul>'
    : '<section class="card"><p class="muted" style="margin:0">' + (host ? clL('No question sets yet. Import a spreadsheet or add a set yourself.', 'ยังไม่มีชุดคำถาม นำเข้าจากสเปรดชีตหรือเพิ่มชุดเอง') : clL('No question sets yet. The owner will add some soon.', 'ยังไม่มีชุดคำถาม เจ้าของห้องจะเพิ่มเร็ว ๆ นี้')) + '</p></section>';
  return (games.length ? '<button type="button" class="btn ghost" data-act="cl-prac" data-v="" style="align-self:flex-start">‹ ' + clL('Back to the game', 'กลับไปที่เกม') + '</button>' : '') + '<section class="cl-how small muted">' + clL('Quick-fire: 10 points per right answer. Written answers: reveal the mark scheme and tick what you got, 10 points per mark. Bonus for answers in a row; play on different days to build your streak.', 'ปรนัย: ตอบถูกได้ 10 คะแนน เขียนตอบ: เปิดเฉลยแล้วติ๊กจุดที่ได้ จุดละ 10 คะแนน ได้โบนัสเมื่อทำได้ติดกัน เล่นต่างวันเพื่อสร้างสถิติต่อเนื่อง') + '</section>' +
    (tags.length > 1 ? '<div class="chips">' + [['all', clL('All topics', 'ทุกหัวข้อ')]].concat(tags.map(t => [t, t])).map(t => '<button type="button" class="chip" data-act="cl-tf" data-v="' + esc(t[0]) + '" aria-pressed="' + (tf === t[0]) + '">' + esc(t[1]) + '</button>').join('') + '</div>' : '') +
    (kinds.length > 1 ? '<div class="chips">' + [['all', clL('All types', 'ทุกแบบ')]].concat(['rc', 'qf', 'laq', 'own'].filter(k => kinds.includes(k)).map(k => [k, KN[k]])).map(t => '<button type="button" class="chip" data-act="cl-kf" data-v="' + t[0] + '" aria-pressed="' + (kf === t[0]) + '">' + esc(t[1]) + '</button>').join('') + '</div>' : '') + sets +
    (host ? '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-act="cl-imp">' + clL('Import from a spreadsheet', 'นำเข้าจากสเปรดชีต') + '</button><button type="button" class="btn ghost" data-act="cl-edit" data-v="new">+ ' + clL('Write a set', 'เขียนชุดคำถาม') + '</button>' + (CL.sets.length ? '<button type="button" class="btn ghost" data-act="cl-mng">' + clL('Manage games and sets', 'จัดการเกมและชุด') + '</button>' : '') + '</div>' : '');
}
/* ---------- the revision game: a map of levels, 1-3 stars each, 70% unlocks the next ---------- */
function clLvKey(gid, i){ return 'g_' + gid + '_' + i; }
function clStars(p){ return p == null ? 0 : p >= 100 ? 3 : p >= 85 ? 2 : p >= 70 ? 1 : 0; }
function clStarRow(n, big){ return '<span class="cl-stars' + (big ? ' big' : '') + '" aria-label="' + n + ' ' + clL(n === 1 ? 'star' : 'stars', 'ดาว') + '">' + [0, 1, 2].map(i => '<i class="' + (i < n ? 'on' : '') + '">★</i>').join('') + '</span>'; }
function clGameStat(g){ const best = clMyScore().best || {}, L = g.lv || [], st = L.map((l, i) => clStars(best[clLvKey(g.id, i)])); const open = i => i === 0 || st[i - 1] >= 1; return { st, open, done: st.filter(x => x > 0).length, stars: st.reduce((a, b) => a + b, 0), next: L.findIndex((l, i) => open(i) && st[i] === 0), due: L.map((l, i) => st[i] >= 1 && best[clRk(g.id, i)] != null && clDay() >= best[clRk(g.id, i)]), get dueN(){ return this.due.filter(Boolean).length; } }; }
/* plain-text formulas in imported questions → $…$ so KaTeX draws them (display only; stored text is unchanged) */
const CL_EL = new Set('H He Li Be B C N O F Ne Na Mg Al Si P S Cl Ar K Ca Sc Ti V Cr Mn Fe Co Ni Cu Zn Ga Ge As Se Br Kr Rb Sr Y Zr Nb Mo Tc Ru Rh Pd Ag Cd In Sn Sb Te I Xe Cs Ba La Ce Pt Au Hg Pb Bi Rn Ra U'.split(' '));
const CL_FKNOWN = new Set('H2 O2 N2 F2 I2 O3 Cl2 Br2 CO2 CO NO NO2 SO2 SO3 CH4 NH3 NH4 PO4 NO3 CO3 SO4 HCO3 H2O H2O2 H2SO4 HNO3 HCl NaOH KOH NaCl KCl CaCO3 C6H12O6 ATP ADP NADH NADPH FADH2'.split(' '));
const CL_UNIT = new Set('m s kg g mol dm cm mm km J kJ K N Pa kPa Hz V A W C Ω'.split(' '));
function clIsFormula(t){
  if (!/^[A-Z(]/.test(t) || !/^(\(?([A-Z][a-z]?)\d*\)?\d*)+$/.test(t)) return false;
  const els = t.match(/[A-Z][a-z]?/g) || []; if (!els.every(e => CL_EL.has(e))) return false;
  if (CL_FKNOWN.has(t)) return /\d/.test(t);
  if (!/\d/.test(t)) return false;
  if (/^[A-Z]{1,4}\d{1,3}$/.test(t)) return false;            // codes like CP1, WBI11, A2, Q3
  return els.length >= 2;
}
function clMath(s){
  s = String(s == null ? '' : s); if (!s || s.indexOf('$') >= 0) return s;
  const keep = [], hold = x => { keep.push(x); return '\u0001' + (keep.length - 1) + '\u0002'; };
  const F = "\\(?[A-Z][a-z]?\\d*(?:\\(?[A-Z][a-z]?\\d*\\)?\\d*)*";
  // whole chemical equations: 2H2 + O2 -> 2H2O, C6H12O6 + 6O2 → 6CO2 + 6H2O
  const side = '(?:\\d*' + F + '(?:\\s*\\([sglaq]{1,2}\\))?)(?:\\s*\\+\\s*\\d*' + F + '(?:\\s*\\([sglaq]{1,2}\\))?)*';
  s = s.replace(new RegExp('(^|[\\s(:])(' + side + '\\s*(?:->|→|⇌|<=>|<->|=>)\\s*' + side + ')(?=$|[\\s.,;:)])', 'g'), (m, a, eq) => {
    const parts = eq.split(/\s*(?:->|→|⇌|<=>|<->|=>|\+)\s*/).map(x => x.replace(/^\d+/, '').replace(/\s*\([sglaq]{1,2}\)$/, ''));
    if (!parts.every(x => clIsFormula(x) || CL_EL.has(x) || CL_FKNOWN.has(x))) return m;
    return a + hold('$\\ce{' + eq.replace(/→/g, '->').replace(/⇌|<=>|<->/g, '<=>').replace(/=>/g, '->') + '}$'); });
  // ions: Fe3+, Na+, Cl-, SO42-, Ca2+ (only next to a space or bracket)
  s = s.replace(/(^|[\s(\/,])(\(?[A-Z][a-z]?(?:\d*[A-Z]?[a-z]?\d*)*?)(\d?)([+\-−])(?=$|[\s),.;:\/])/g, (m, a, f, n, sg) => {
    const base = f; if (!(CL_EL.has(base) || clIsFormula(base) || CL_FKNOWN.has(base))) return m;
    if (!n && base.length > 2 && !CL_FKNOWN.has(base) && !clIsFormula(base)) return m;
    return a + hold('$\\ce{' + base + '^{' + (n || '') + (sg === '+' ? '+' : '-') + '}}$'); });
  // single formulas: H2O, CO2, C6H12O6, Ca(OH)2
  s = s.replace(/(^|[\s(\/,'"“‘-])([A-Z][A-Za-z0-9()]*\d[A-Za-z0-9()]*)(?=$|[\s),.;:'"”’\/-])/g, (m, a, t) => { let tail = ''; while (/\)$/.test(t) && (t.match(/\(/g) || []).length < (t.match(/\)/g) || []).length){ t = t.slice(0, -1); tail = ')' + tail; } return clIsFormula(t) ? a + hold('$\\ce{' + t + '}$') + tail : m; });
  // powers: x^2, 10^-3, m s^-2, ×10^5
  s = s.replace(/(\d+(?:\.\d+)?\s*[x×]\s*10|[A-Za-z0-9)]+)\^\(?(-?\d+(?:\.\d+)?)\)?/g, (m, b, e) => hold('$' + (CL_UNIT.has(b) ? '\\mathrm{' + b + '}' : b.replace(/\s*[x×]\s*10$/, ' \\times 10')) + '^{' + e + '}$'));
  // short equations of symbols: v = u + at, E = mc^2, I = V/R, F = ma (each term at most 2 letters)
  const TK = '(?:[A-Za-z]{1,2}(?![A-Za-z])|\\d+(?:\\.\\d+)?|\\u0001\\d+\\u0002)', SEP = '(?:\\s*[+\\-−×*/]\\s*|(?=[A-Za-z\\d(\\u0001]))';
  s = s.replace(new RegExp('(^|[\\s(:])([A-Za-z](?:_?[A-Za-z0-9]{0,2})?|\\u0001\\d+\\u0002)\\s*=\\s*(\\(?' + TK + '(?:' + SEP + '\\(?' + TK + '\\)?)*)(?=$|[\\s,.;:)])', 'g'), (m, a, l, r) => {
    if (!/[A-Za-z]/.test(r.replace(/\u0001\d+\u0002/g, '')) && !/\u0001/.test(r)) return m;
    const unhold = x => x.replace(/\u0001(\d+)\u0002/g, (q, i) => keep[+i].slice(1, -1));
    if (CL_EL.has(l) && CL_EL.has(r.trim())) return a + hold('$\\ce{' + l + '=' + r.trim() + '}$');
    return a + hold('$' + unhold(l) + ' = ' + unhold(r).replace(/\*/g, ' \\times ').replace(/×/g, ' \\times ').replace(/−/g, '-') + '$'); });
  return s.replace(/\u0001(\d+)\u0002/g, (m, i) => keep[+i]);
}
/* ---------- question order inside a level: quick ones first ----------
   score 1 = multiple choice or recall (Name/State/Define…), 2 = Describe/Outline or 1–2 marks, 3 = Explain/Compare or 3–4 marks, 4 = Evaluate/Discuss or 5+ marks.
   A Difficulty column in the spreadsheet wins. Ties keep the shorter question first, then the file's order. */
const CL_CMD = [[/^(name|state|give|identify|define|list|label|what\s+(is|are|was|were|does|do)|which|who|when|where|true or false)\b/i, 1], [/^(describe|outline|calculate|suggest|determine|draw|complete|sketch|how\s+(many|much|does|do))\b/i, 2], [/^(explain|compare|deduce|justify|predict|show that|contrast|interpret|why)\b/i, 3], [/^(evaluate|discuss|analy[sz]e|assess|explain fully|critically)\b/i, 4]];
function clDiff(q, gid){
  const st = gid && CL.qst && CL.qst[gid], k = st && clKey(q.q), n = st && st.n && st.n[k] || 0;
  if (n >= 5){ const p = ((st.r && st.r[k]) || 0) / n; return p >= .85 ? 1 : p >= .65 ? 2 : p >= .4 ? 3 : 4; }
  if (q.d) return q.d;
  if (Array.isArray(q.a) && q.a.length >= 2) return 1;
  const m = (q.m || []).length || 1, mk = m <= 2 ? 2 : m <= 4 ? 3 : 4, t = String(q.q || '').replace(/^\s*(\(?[a-z0-9]{1,3}[.)]\s+)+/i, '').trim(), c = CL_CMD.find(r => r[0].test(t));
  let s = c ? Math.max(c[1], m >= 3 ? mk : 1) : mk; if (m === 1 && String(q.m[0] || '').length > 120) s++; return Math.min(4, s);
}
function clRank(qs, gid){
  const r = qs.map((q, i) => ({ q, i, d: clDiff(q, gid), n: String(q.q || '').length })).sort((a, b) => (a.d - b.d) || (a.n - b.n) || (a.i - b.i)).map(x => x.q);
  const isM = q => Array.isArray(q.a) && q.a.length >= 2, mc = r.filter(isM);
  if (mc.length >= 2 && mc.length < r.length){ const last = mc[mc.length - 1]; r.splice(r.indexOf(last), 1); r.push(last); }
  return r;
}
function clDiffParse(v){ const s = String(v || '').trim().toLowerCase(); if (!s) return 0; if (/^e|easy|low/.test(s)) return 1; if (/^m|med/.test(s)) return 2; if (/^h|hard|high/.test(s)) return 4; const n = parseFloat(s); return n >= 1 && n <= 3 ? [0, 1, 2, 4][Math.round(n)] : n > 3 && n <= 5 ? Math.min(4, Math.round(n * .8)) : 0; }
function clMins(qs){ const s = qs.reduce((a, q) => a + (Array.isArray(q.a) && q.a.length >= 2 ? 20 : 30 + 25 * ((q.m || []).length || 1)), 0); return Math.max(1, Math.round(s / 60)); }

/* ---------- refresh (growing gaps) and private mistakes ---------- */
const CL_GAPS = [3, 7, 14, 30];
function clDay(){ return Math.floor(Date.parse(todayStr() + 'T00:00:00Z') / 864e5); }
function clRk(gid, i){ return 'r_' + gid + '_' + i; }
function clVk(gid, i){ return 'v_' + gid + '_' + i; }
function clKey(t){ let h = 5381; t = String(t || ''); for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return 'k' + (h >>> 0).toString(36); }
function clMissAll(gid){ const M = state.clMiss = state.clMiss || {}; return M[gid] || (M[gid] = {}); }
function clMissMark(gid, lvi, q, right){
  if (!gid || lvi == null || !q) return; const M = clMissAll(gid), k = clKey(q.q);
  if (right){ if (M[k]){ M[k].ok = (M[k].ok || 0) + 1; if (M[k].ok >= 2) delete M[k]; } }
  else { M[k] = { lv: lvi, ok: 0, t: Date.now() }; const ks = Object.keys(M); if (ks.length > 300) ks.sort((a, b) => M[a].t - M[b].t).slice(0, ks.length - 300).forEach(x => delete M[x]); }
}
function clMissFor(g, ch){ const M = clMissAll(g.id), L = g.lv || []; return Object.keys(M).filter(k => L[M[k].lv] && (ch == null || L[M[k].lv].ch === ch) && (L[M[k].lv].qs || []).some(q => clKey(q.q) === k)); }
/* remember the next step so the Today tab can show it without loading the class */
function clSaveToday(g, G){
  try {
    const best = clMyScore().best || {}, L = g.lv || [], dues = L.map((l, i) => G.st[i] >= 1 ? best[clRk(g.id, i)] : null).filter(x => x != null);
    const T = { cid: CL.cid, cn: CL.cls && CL.cls.n || '', gid: g.id, gt: g.t, dues, miss: clMissFor(g).length, next: G.next, nn: G.next >= 0 ? L[G.next].n : '', nm: G.next >= 0 ? clMins(L[G.next].qs.slice(0, 10)) : 0, gl: CL.goal && CL.goal.n ? (() => { const X = clGoalStat(); return [X.total, X.target, X.wk]; })() : null };
    const o = state.clToday || {}; if (JSON.stringify([o.cid, o.gid, o.gt, o.dues, o.miss, o.next, o.nn, o.cn, o.gl]) !== JSON.stringify([T.cid, T.gid, T.gt, T.dues, T.miss, T.next, T.nn, T.cn, T.gl])){ state.clToday = T; commitQuiet(); }
  } catch(e){}
}

/* ---------- level start card ---------- */
function clViewPre(){
  const P = CL.pre, g = CL.sets.find(x => x.id === P.gid); if (!g){ CL.pre = null; return clViewPlay(); }
  const l = g.lv[P.i], G = clGameStat(g), qs = l.qs || [], n = Math.min(10, qs.length), mc = qs.filter(q => Array.isArray(q.a) && q.a.length >= 2).length, mcN = Math.round(mc * n / Math.max(1, qs.length)), wr = n - mcN, st = G.st[P.i], due = G.due[P.i];
  return '<div class="stack cl-v"><button type="button" class="linkbtn small" data-act="cl-pre-x" style="align-self:flex-start">‹ ' + clL('Back to the tower', 'กลับไปที่หอคอย') + '</button>' +
    '<section class="card stack cl-pre"><div class="small muted">' + clL('Level ', 'ด่าน ') + (P.i + 1) + (l.ch ? ' · ' + (/^\d/.test(l.ch) ? clL('Topic ', 'หัวข้อ ') + esc(l.ch) : esc(l.ch)) : '') + '</div><h1 style="margin:0">' + esc(l.n) + '</h1>' +
      (st ? clStarRow(st, true) : '') +
      '<ul class="cl-facts"><li><b>' + n + '</b><span>' + clL('questions', 'ข้อ') + '</span></li><li><b>~' + clMins(clRank(qs.slice(0, 10))) + '</b><span>' + clL('minutes', 'นาที') + '</span></li><li><b>' + wr + '</b><span>' + clL('written', 'เขียนตอบ') + '</span></li></ul>' +
      '<p class="small muted" style="margin:0">' + (mcN && wr ? clL('Quick questions first, then the written ones.', 'เริ่มจากข้อเร็ว แล้วตามด้วยข้อเขียนตอบ') : wr ? clL('Answer in your head or type, then check against the mark scheme.', 'ตอบในใจหรือพิมพ์ แล้วตรวจกับเฉลย') : clL('Pick the right answer for each question.', 'เลือกคำตอบที่ถูกในแต่ละข้อ')) +
        (due ? ' ' + clL('This level needs a refresh: score 70% to make it shine again (half points for a replay).', 'ด่านนี้ต้องทบทวน: ได้ 70% เพื่อให้กลับมาเงางาม (รีเพลย์ได้คะแนนครึ่งหนึ่ง)') : st ? ' ' + clL('Replays earn half points.', 'เล่นซ้ำได้คะแนนครึ่งหนึ่ง') : ' ' + clL('Score 70% to earn a star and open the next level.', 'ได้ 70% เพื่อรับดาวและเปิดด่านถัดไป')) + '</p>' +
      '<button type="button" class="btn primary cl-big-btn" data-act="cl-lv-go">' + (due ? clL('Start refresh', 'เริ่มทบทวน') : st ? clL('Play again', 'เล่นอีกครั้ง') : clL('Start', 'เริ่ม')) + '</button></section></div>';
}

/* ---------- owner progress grid: stars per level, never marks or mistakes ---------- */
function clViewProg(){
  const games = CL.sets.filter(x => x.k === 'game');
  if (!games.length) return '<section class="card"><p class="muted" style="margin:0">' + clL('Import a spreadsheet to make a revision game first.', 'นำเข้าสเปรดชีตเพื่อสร้างเกมทบทวนก่อน') + '</p></section>';
  const g = games.find(x => x.id === CL.pg) || games.find(x => x.id === CL.gid) || games[0], L = g.lv || [], dn = clDay(), c = CL.cls || {};
  const ids = [...new Set(Object.keys(c.m || {}).concat(CL.scores.map(s => s.id)))].filter(id => (c.m || {})[id]);
  const rows = ids.map(id => { const s = CL.scores.find(x => x.id === id) || {}, best = s.best || {}, st = L.map((l, i) => clStars(best[clLvKey(g.id, i)])), due = L.map((l, i) => st[i] >= 1 && best[clRk(g.id, i)] != null && dn >= best[clRk(g.id, i)]);
    return { n: (c.m[id] && c.m[id].n) || s.n || '?', st, due, done: st.filter(x => x).length }; }).sort((a, b) => b.done - a.done || String(a.n).localeCompare(String(b.n)));
  return '<section class="card stack"><div class="card-h"><h2>' + clL('Progress', 'ความก้าวหน้า') + '</h2></div>' +
    (games.length > 1 ? '<div class="chips">' + games.map(x => '<button type="button" class="chip" data-act="cl-pg" data-v="' + x.id + '" aria-pressed="' + (x.id === g.id) + '">' + esc(x.t) + '</button>').join('') + '</div>' : '') +
    '<p class="small muted" style="margin:0">' + clL('Stars per level for each member. ↻ means the level needs a refresh. Answers, marks and mistakes stay private.', 'ดาวในแต่ละด่านของสมาชิก ↻ หมายถึงด่านต้องทบทวน คำตอบ คะแนนเก็บ และข้อผิดยังเป็นส่วนตัว') + '</p>' +
    '<div class="cl-grid-wrap"><table class="cl-grid"><thead><tr><th scope="col">' + clL('Member', 'สมาชิก') + '</th><th scope="col">' + clL('Done', 'ผ่าน') + '</th>' + L.map((l, i) => '<th scope="col" title="' + esc(l.n) + '">' + (i + 1) + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr><th scope="row">' + esc(r.n) + '</th><td>' + r.done + '/' + L.length + '</td>' + r.st.map((n, i) => '<td class="s' + n + (r.due[i] ? ' due' : '') + '" title="' + esc(L[i].n) + ': ' + n + ' ★' + (r.due[i] ? ' ↻' : '') + '">' + (n ? n + (r.due[i] ? '↻' : '') : '') + '</td>').join('') + '</tr>').join('') +
    '</tbody></table></div>' + clMissedHtml(g) + '</section>';
}
function clMissedHtml(g){
  const st = CL.qst && CL.qst[g.id]; if (!st || !st.n) return '';
  const byK = {}; (g.lv || []).forEach((l, li) => (l.qs || []).forEach(q => { byK[clKey(q.q)] = { q, li }; }));
  const rows = Object.keys(st.n).filter(k => byK[k] && st.n[k] >= 5).map(k => ({ k, n: st.n[k], p: Math.round(100 * ((st.r && st.r[k]) || 0) / st.n[k]) })).sort((a, b) => a.p - b.p || b.n - a.n);
  const hard = rows.filter(r => r.p < 70).slice(0, 6);
  if (rows.length && !hard.length) return '<p class="small muted" style="margin:0">' + clL('No question is often missed yet: every question answered 5+ times is right at least 70% of the time.', 'ยังไม่มีข้อที่มักตอบผิด ทุกข้อที่ตอบ 5 ครั้งขึ้นไปถูกอย่างน้อย 70%') + '</p>';
  if (!rows.length) return '<p class="small muted" style="margin:0">' + clL('Once questions have been answered 5 times, the ones the class finds hardest will show here, and levels will put easier questions first. Totals are anonymous.', 'เมื่อคำถามถูกตอบครบ 5 ครั้ง ข้อที่ห้องพบว่ายากที่สุดจะแสดงที่นี่ และด่านจะเรียงข้อง่ายก่อน ยอดรวมไม่ระบุตัวตน') + '</p>';
  return '<h3 style="margin:8px 0 0">' + clL('Often missed', 'ข้อที่มักตอบผิด') + '</h3><p class="small muted" style="margin:0">' + clL('Anonymous class totals: nobody, including you, can see who answered what.', 'ยอดรวมของห้องแบบไม่ระบุตัวตน ไม่มีใครเห็นว่าใครตอบอะไร รวมถึงคุณ') + '</p><ol class="cl-often">' +
    hard.map(r => '<li><span class="grow">' + esc(clMath(byK[r.k].q.q)) + '<span class="small muted"> · ' + clL('Level ', 'ด่าน ') + (byK[r.k].li + 1) + '</span></span><b>' + r.p + '%</b><span class="small muted">' + clL('right of ', 'ถูก จาก ') + r.n + '</span></li>').join('') + '</ol>';
}

/* ---------- live quiz banner on every tab ---------- */
async function clWatch(){
  if (!FB.user || CL.wat) return; CL.wat = 1; CL.wun = [];
  try {
    if (CL.idx == null) await clLoadIdx(); const me = clMe(), ids = Object.keys(CL.idx || {}).filter(c => (CL.idx[c] || {}).st === 'in'); CL.wl = {};
    try { state.clIn = ids; } catch(e){}
    ids.forEach(cid => { try { CL.wun.push(clF().onSnapshot(clRef('classes', cid, 'live', 'now'), s => { const d = s.exists() ? s.data() : null; CL.wl[cid] = d && ['lobby', 'q', 'rev'].includes(d.st) && d.host !== me ? { t: d.title || '', n: (CL.idx[cid] || {}).n || '' } : null; clBan(); }, () => {})); } catch(e){} });
  } catch(e){}
}
function clBan(){
  let el = document.getElementById('cl-gban'); const live = Object.keys(CL.wl || {}).filter(c => CL.wl[c] && !(route() === 'class' && CL.cid === c));
  if (!live.length){ if (el) el.remove(); return; }
  const c = live[0], w = CL.wl[c];
  if (!el){ el = document.createElement('button'); el.type = 'button'; el.id = 'cl-gban'; el.className = 'cl-gban'; document.body.appendChild(el); el.addEventListener('click', () => { const cc = el.dataset.c; window.CL_GO = { cid: cc }; if (route() === 'class') render(); else go('class'); }); }
  el.dataset.c = c; el.innerHTML = '<span class="cl-dot"></span><span class="grow"><b>' + clL('Live quiz in ', 'ควิซสดใน ') + esc(w.n) + '</b>' + (w.t ? '<span class="small"> · ' + esc(w.t) + '</span>' : '') + '</span><span class="btn sm primary">' + clL('Join', 'เข้าร่วม') + '</span>';
}
window.addEventListener('hashchange', () => setTimeout(() => { try { clBan(); } catch(e){} }, 50));
/* the tower: each topic is a floor, each level a block on the floor's two front faces; the list beside it is the accessible control */
function clTowerFloors(L){
  const chs = [...new Set(L.map(l => l.ch))], per = chs.map(ch => L.map((l, i) => i).filter(i => L[i].ch === ch));
  const k = 3, cap = 2 * k - 1, fl = [];
  per.forEach((idx, c) => { for (let p = 0; p < idx.length; p += cap) fl.push({ ch: chs[c], idx: idx.slice(p, p + cap), part: p ? Math.floor(p / cap) + 1 : 0 }); });
  return { k, fl };
}
function clTower(g, G){
  const L = g.lv || [], T = clTowerFloors(L), k = T.k, F = T.fl.length, S = 30, c = .866;
  const P = (x, y, z) => [+((x - y) * c * S).toFixed(1), +((x + y) * .5 * S - z * S).toFixed(1)];
  const poly = (pts, cls, extra) => '<polygon class="' + cls + '" points="' + pts.map(p => p.join(',')).join(' ') + '"' + (extra || '') + '/>';
  const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  const quad = (q, u0, u1, v0, v1) => { const at = (u, v) => lerp(lerp(q[3], q[2], u), lerp(q[0], q[1], u), v); return [at(u0, v1), at(u1, v1), at(u1, v0), at(u0, v0)].map(p => p.map(n => +n.toFixed(1))); };
  const H = 1.25, top = F + H + 1.6, minX = -k * c * S - 8, maxX = k * c * S + 4 * S, minY = P(k / 2, k / 2, top)[1] - 10, maxY = P(k + .5, k + .5, -.4)[1] + 8;
  let out = '';
  // base plate
  const b0 = -.6, b1 = k + .6;
  out += poly([P(b0, b1, 0), P(b1, b1, 0), P(b1, b1, -.4), P(b0, b1, -.4)], 'tw-bl') + poly([P(b1, b0, 0), P(b1, b1, 0), P(b1, b1, -.4), P(b1, b0, -.4)], 'tw-br') + poly([P(b0, b0, 0), P(b1, b0, 0), P(b1, b1, 0), P(b0, b1, 0)], 'tw-bt');
  T.fl.forEach((f, z) => {
    const reached = f.idx.some(i => G.open(i)), done = f.idx.every(i => G.st[i] >= 1);
    out += '<g class="tw-floor' + (reached ? '' : ' ghost') + (done ? ' fdone' : '') + '">';
    for (let s = 0; s < 2 * k - 1; s++){
      const i = f.idx[s], faces = [];
      if (s <= k - 1) faces.push(['L', [P(s, k, z + 1), P(s + 1, k, z + 1), P(s + 1, k, z), P(s, k, z)]]);
      if (s >= k - 1){ const y = 2 * k - 2 - s; faces.push(['R', [P(k, y, z + 1), P(k, y + 1, z + 1), P(k, y + 1, z), P(k, y, z)]]); }
      if (i == null){ faces.forEach(([side, q]) => { out += poly(q, 'tw-' + side + ' st'); }); continue; }
      const n = G.st[i], lock = !G.open(i), cur = i === G.next, cls = lock ? 'lock' : n ? 'done s' + n + (G.due[i] ? ' due' : '') : cur ? 'cur' : 'open';
      out += '<g class="tw-lv ' + cls + (CL.pop === g.id + ':' + i ? ' pop' : '') + '" data-act="cl-lv" data-v="' + i + '"><title>' + esc(clL('Level ', 'ด่าน ') + (i + 1) + ': ' + L[i].n) + '</title>';
      faces.forEach(([side, q], fi) => { const w = quad(q, .2, .8, .18, .78); out += poly(q, 'tw-' + side) + poly(w, 'tw-w');
        const m = [(w[0][0] + w[2][0]) / 2, (w[0][1] + w[2][1]) / 2]; if (fi) return;
        out += '<text class="tw-t" x="' + m[0].toFixed(1) + '" y="' + (m[1] + 4).toFixed(1) + '">' + (n ? (G.due[i] ? '↻' : '★'.repeat(n)) : lock ? '' : (i + 1)) + '</text>'; });
      out += '</g>';
    }
    out += '<polyline class="tw-sep' + (f.part ? '' : ' top') + '" points="' + [P(0, k, z), P(k, k, z), P(k, 0, z)].map(p => p.join(',')).join(' ') + '"/>';
    const lp = P(k, 0, z + .5); if (!f.part) out += '<text class="tw-lab" x="' + (lp[0] + 10) + '" y="' + (lp[1] + 4) + '">' + esc(f.ch ? (/^\d/.test(f.ch) ? clL('Topic ', 'หัวข้อ ') + f.ch : f.ch) : clL('Levels', 'ด่าน')) + (T.fl.filter(x => x.ch === f.ch).every(x => x.idx.every(i => G.st[i] >= 1)) ? ' ✓' : '') + (G.fix && G.fix[f.ch] ? '<tspan class="tw-fix"> · ' + G.fix[f.ch] + clL(' to fix', ' ข้อต้องแก้') + '</tspan>' : '') + '</text>'; out += '</g>';
  });
  const all = G.done === L.length && L.length, a0 = (k - 1) / 2, a1 = a0 + 1, ap = P(k / 2, k / 2, F + H);
  out += '<g class="tw-roof' + (all ? ' won' : '') + '">' + poly([P(0, 0, F), P(k, 0, F), P(k, k, F), P(0, k, F)], 'tw-top') + poly([P(.18, .18, F), P(k - .18, .18, F), P(k - .18, k - .18, F), P(.18, k - .18, F)], 'tw-top2') +
    poly([P(a0, a1, F), P(a1, a1, F), ap], 'tw-rl') + poly([P(a1, a1, F), P(a1, a0, F), ap], 'tw-rr') +
    '<line class="tw-pole" x1="' + ap[0] + '" y1="' + ap[1] + '" x2="' + ap[0] + '" y2="' + (ap[1] - 1.5 * S) + '"/>' +
    '<path class="tw-flag" d="M' + ap[0] + ' ' + (ap[1] - 1.5 * S) + ' l' + (S * .9) + ' ' + (S * .3) + ' l' + (-S * .9) + ' ' + (S * .3) + 'z"/></g>';
  return '<svg class="tw" viewBox="' + [minX, minY, maxX - minX, maxY - minY].map(n => n.toFixed(0)).join(' ') + '" role="img" aria-label="' + esc(clL('Tower: ', 'หอคอย: ') + G.done + '/' + L.length + clL(' levels built', ' ด่านที่สร้างแล้ว')) + '">' + out + '</svg>';
}
function clViewGame(games){
  const un = t => { const m = /unit\s*(\d+)/i.exec(t || ''); return m ? +m[1] : 999; };
  games = games.slice().sort((a, b) => (un(a.t) - un(b.t)) || String(a.t).localeCompare(String(b.t), undefined, { numeric: true }));
  const g = games.find(x => x.id === CL.gid) || games[0]; CL.gid = g.id;
  const L = g.lv || [], G = clGameStat(g), host = clHost(), chs = [...new Set(L.map(l => l.ch))], snd = clSndOn(), mk = clMissFor(g); G.fix = {}; mk.forEach(k => { const c = L[clMissAll(g.id)[k].lv].ch; G.fix[c] = (G.fix[c] || 0) + 1; }); clSaveToday(g, G);
  const dueI = G.due.indexOf(true), step = dueI >= 0 ? { i: dueI, t: clL('Refresh: level ', 'ทบทวน: ด่าน ') + (dueI + 1) } : G.next >= 0 ? { i: G.next, t: (G.done ? clL('Continue: level ', 'เล่นต่อ: ด่าน ') : clL('Start: level ', 'เริ่ม: ด่าน ')) + (G.next + 1) } : null;
  const row = i => { const n = G.st[i], lock = !G.open(i), cur = i === G.next;
    return '<li><button type="button" class="cl-lrow ' + (lock ? 'lock' : n ? 'done' + (G.due[i] ? ' due' : '') : cur ? 'cur' : 'open') + '" data-act="cl-lv" data-v="' + i + '"' + (cur ? ' aria-current="step"' : '') + '>' +
      '<span class="cl-lic" aria-hidden="true">' + (n ? (G.due[i] ? '↻' : '✓') : lock ? '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>' : cur ? '▶' : (i + 1)) + '</span>' +
      '<span class="cl-ltx"><b>' + esc(L[i].n) + '</b><span class="small">' + clL('Level ', 'ด่าน ') + (i + 1) + ' · ' + (L[i].qs || []).length + ' ' + clL('questions', 'ข้อ') + (lock ? ' · ' + clL('locked', 'ล็อกอยู่') : G.due[i] ? ' · <b class="cl-duet">' + clL('needs a refresh', 'ต้องทบทวน') + '</b>' : '') + '</span></span>' + (n ? clStarRow(n) : '') + '</button></li>'; };
  const list = chs.map(ch => { const idx = L.map((l, i) => i).filter(i => L[i].ch === ch), d = idx.filter(i => G.st[i] >= 1).length;
    return '<h3 class="cl-lh"><span>' + esc(ch ? (/^\d/.test(ch) ? clL('Topic ', 'หัวข้อ ') + ch : ch) : clL('Levels', 'ด่าน')) + '</span><span class="small muted">' + d + '/' + idx.length + '</span></h3><ol class="cl-lrows">' + (G.fix[ch] ? '<li><button type="button" class="cl-lrow fix" data-act="cl-fix" data-v="' + esc(ch) + '"><span class="cl-lic" aria-hidden="true">!</span><span class="cl-ltx"><b>' + clL('Fix my mistakes', 'แก้ข้อที่ผิด') + '</b><span class="small">' + G.fix[ch] + ' ' + clL(G.fix[ch] === 1 ? 'question' : 'questions', 'ข้อ') + ' · ' + clL('only you can see these', 'เห็นได้เฉพาะคุณ') + '</span></span></button></li>' : '') + idx.map(row).join('') + (() => { const all = d === idx.length;
      return '<li><button type="button" class="cl-lrow exam' + (all ? '' : ' soon') + '" data-act="cl-br" data-v="' + esc(ch) + '"><span class="cl-lic" aria-hidden="true">' + (all ? '✎' : '<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>') + '</span><span class="cl-ltx"><b>' + clL('Exam practice', 'ฝึกแบบข้อสอบ') + '</b><span class="small">' + (all ? clL('Real exam-style questions on this topic', 'คำถามแบบข้อสอบจริงของหัวข้อนี้') : clL('Opens when you clear every level above (' + d + '/' + idx.length + ')', 'เปิดเมื่อผ่านทุกด่านข้างบน (' + d + '/' + idx.length + ')')) + '</span></span></button></li>'; })() + '</ol>'; }).join('');
  const key = g.id + ':' + G.next; if (CL.lscroll !== key){ CL.lscroll = key; setTimeout(() => { const box = document.querySelector('.cl-lvlist'), r = box && box.querySelector('.cl-lrow.cur'); if (box && r && box.scrollHeight > box.clientHeight + 4) box.scrollTop = r.offsetTop - box.offsetTop - 80; }, 40); }
  if (CL.pop) setTimeout(() => { CL.pop = null; }, 1600);
  const nRep = host ? new Set((CL.reps || []).map(r => r.s + '|' + r.k)).size : 0;
  return '<div class="stack cl-game">' + clGoalCard() +
    (nRep ? '<button type="button" class="cl-repban" data-act="cl-mng"><span class="cl-badge">' + nRep + '</span><span class="grow">' + clL(nRep === 1 ? 'A student reported a question' : 'Students reported ' + nRep + ' questions', 'นักเรียนรายงานคำถาม ' + nRep + ' ข้อ') + '</span><span class="btn sm">' + clL('Review', 'ตรวจดู') + '</span></button>' : '') +
    (games.length > 1 ? '<div class="chips">' + games.map(x => '<button type="button" class="chip" data-act="cl-game" data-v="' + x.id + '" aria-pressed="' + (x.id === g.id) + '">' + esc(x.t) + (x.h ? ' · ' + clL('hidden', 'ซ่อน') : '') + '</button>').join('') + '</div>' : '') +
    '<section class="card cl-ghead"><div class="grow"><div class="small muted">' + clL('Revision game', 'เกมทบทวน') + (g.h ? ' · <b>' + clL('hidden from students', 'ซ่อนจากนักเรียน') + '</b>' : '') + '</div><h2 style="margin:2px 0 6px">' + esc(g.t) + '</h2>' +
      '<div class="cl-gbar"><i style="width:' + (L.length ? 100 * G.done / L.length : 0) + '%"></i></div><p class="small" style="margin:6px 0 0"><b>' + G.done + '/' + L.length + '</b> ' + clL('levels', 'ด่าน') + ' · <b>' + G.stars + '/' + L.length * 3 + '</b> ★</p></div>' +
      '<div class="cl-gact">' + (step ? '<button type="button" class="btn primary" data-act="cl-lv" data-v="' + step.i + '">' + step.t + '</button><span class="small muted">' + esc(L[step.i].n) + ' · ~' + clMins(L[step.i].qs.slice(0, 10)) + ' ' + clL('min', 'นาที') + '</span>' : G.done === L.length ? '<span class="pill good">' + clL('All levels cleared', 'ผ่านครบทุกด่าน') + '</span>' : '') +
      (G.dueN > 1 ? '<span class="small cl-duet">' + G.dueN + ' ' + clL('levels need a refresh', 'ด่านต้องทบทวน') + '</span>' : '') + clSndBtn(snd) + '</div></section>' +
    '<div class="cl-gwrap"><div class="cl-scene">' + clTower(g, G) + '</div>' +
      '<aside class="card cl-lvlist" aria-label="' + clL('Levels', 'ด่าน') + '"><h2 style="margin:0">' + clL('Levels', 'ด่าน') + '</h2><p class="small muted" style="margin:2px 0 6px">' + clL('Score 70% for a star and the next level. 85% for two stars, 100% for three.', 'ได้ 70% เพื่อรับดาวและด่านถัดไป 85% ได้ 2 ดาว 100% ได้ 3 ดาว') + '</p>' + list + '</aside></div>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn" data-act="cl-prac" data-v="1">' + clL('Practice sets and live quiz', 'ชุดฝึกและควิซสด') + '</button>' + (host ? '<button type="button" class="btn ghost" data-act="cl-mng">' + clL('Manage games and sets', 'จัดการเกมและชุด') + '</button>' : '') + (G.done ? '<button type="button" class="linkbtn small" data-act="cl-reset" data-v="' + g.id + '">' + clL('Reset my stars', 'เริ่มดาวของฉันใหม่') + '</button>' : '') + '</div></div>';
}
/* sound: uses the site's own sound setting (off until turned on) */
function clSndOn(){ const m = (typeof prefs === 'function' && prefs().sfx) || 'off'; return m !== 'off'; }
function clSndBtn(on){ return '<button type="button" class="btn sm ghost cl-snd" data-act="cl-snd" aria-pressed="' + on + '" aria-label="' + (on ? clL('Sound on. Turn off', 'เสียงเปิดอยู่ ปิดเสียง') : clL('Sound off. Turn on', 'เสียงปิดอยู่ เปิดเสียง')) + '" title="' + (on ? clL('Sound on', 'เปิดเสียง') : clL('Sound off', 'ปิดเสียง')) + '"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 6 9H3v6h3l5 4z"/>' + (on ? '<path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>' : '<path d="m16 9 5 6M21 9l-5 6"/>') + '</svg><span>' + (on ? clL('Sound on', 'เสียงเปิด') : clL('Sound off', 'เสียงปิด')) + '</span></button>'; }
function clSfx(k, a){ try { if (typeof sfx === 'function') sfx(k, false, a); } catch(e){} }
/* ---------- exam bridge: from class questions to real exam-style practice on the site ---------- */
const CL_SYN = { cardiac: 'heart', heart: 'heart', circulation: 'heart', circulatory: 'heart', blood: 'heart', vessel: 'heart', artery: 'heart', vein: 'heart', haemoglobin: 'heart', hemoglobin: 'heart', atherosclerosis: 'cardiovascular', cvd: 'cardiovascular', risk: 'cardiovascular', obesity: 'cardiovascular', cholesterol: 'cardiovascular',
  glucose: 'carbohydrate', starch: 'carbohydrate', glycogen: 'carbohydrate', cellulose: 'carbohydrate', sugar: 'carbohydrate', monosaccharide: 'carbohydrate', disaccharide: 'carbohydrate', polysaccharide: 'carbohydrate', lipid: 'lipid', triglyceride: 'lipid', phospholipid: 'lipid', fat: 'lipid', amino: 'protein', protein: 'protein',
  lung: 'gas', alveoli: 'gas', alveolus: 'gas', fick: 'gas', ventilation: 'gas', membrane: 'membrane', osmosis: 'membrane', diffusion: 'membrane', transport: 'membrane', enzyme: 'enzyme', inhibitor: 'enzyme', dna: 'dna', replication: 'dna', nucleotide: 'nucleic', rna: 'nucleic', transcription: 'synthesis', translation: 'synthesis', codon: 'synthesis', mutation: 'mutation', inheritance: 'inheritance', allele: 'inheritance', genetic: 'inheritance', cystic: 'inheritance' };
function clStemSet(t){ const out = new Set(); clWords(t).forEach(w => { out.add(w); if (CL_SYN[w]) out.add('#' + CL_SYN[w]); }); return out; }
function clUnitList(){ try { return (typeof SUBJECTS !== 'undefined' ? SUBJECTS : []).flatMap(s => s.units.map(u => ({ c: u.c, l: u.l, n: u.n, s: s.name || s.short }))); } catch(e){ return []; } }
function clGuessUnit(text){
  const t = String(text || ''), code = /\b(W[A-Z]{2}\d{2})\b/i.exec(t); const U = clUnitList();
  if (code && U.some(u => u.c === code[1].toUpperCase())) return code[1].toUpperCase();
  const m = /unit\s*(\d+)/i.exec(t); if (!m) return '';
  const subj = (typeof SUBJECTS !== 'undefined' ? SUBJECTS : []).find(s => new RegExp('\\b' + String(s.name || s.short).split(/\s+/)[0] + '\\b', 'i').test(t) && !(/further/i.test(t) && !/further/i.test(s.name)));
  if (!subj) return ''; const u = subj.units.find(x => x.l === 'Unit ' + m[1]); return u ? u.c : '';
}
function clUnitName(c){ const u = typeof UNIT !== 'undefined' && UNIT[c]; return u ? (u.l + ' ' + u.n) : c; }
function clTopicMatch(u, names){
  const U = typeof UNIT !== 'undefined' && UNIT[u]; if (!U) return [];
  const have = new Set(); names.forEach(n => clStemSet(String(n).replace(/^\s*[\d.]+\s*/, '')).forEach(w => have.add(w)));
  return U.t.map((name, i) => { const w = clStemSet(name); let s = 0; w.forEach(x => { if (have.has(x)) s += x[0] === '#' ? 2 : 1; }); return { i, s }; }).filter(x => x.s > 0).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 4).map(x => x.i).sort((a, b) => a - b);
}
function clBridgeTopic(u, i){
  const U = UNIT[u], own = (typeof TQ_LIST !== 'undefined' ? TQ_LIST : []).filter(x => x.u === u && x.t === i), pr = own.filter(x => x.d < 4).length, ex = own.filter(x => x.d === 4).length, pk = (typeof pmtPacks === 'function' ? pmtPacks(u, i) : []);
  if (!pr && !ex && !pk.length) return '';
  return '<li class="cl-brt"><b>' + esc(U.t[i]) + '</b><div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px">' +
    (pr ? '<button type="button" class="btn sm primary" data-act="cl-br-go" data-k="tq-start" data-u="' + u + '" data-t="' + i + '">' + clL('Practice questions (' + pr + ')', 'ข้อฝึก (' + pr + ')') + '</button>' : '') +
    (ex ? '<button type="button" class="btn sm" data-act="cl-br-go" data-k="tq-exam" data-u="' + u + '" data-t="' + i + '">' + clL('Exam-style (' + ex + ')', 'แบบข้อสอบ (' + ex + ')') + '</button>' : '') +
    (!pr && !ex ? '<span class="small muted">' + clL('Real exam questions below', 'ข้อสอบจริงอยู่ด้านล่าง') + '</span>' : '') + '</div></li>';
}
function clViewBridge(){
  const g = CL.sets.find(x => x.id === CL.br.gid); if (!g){ CL.br = null; return clViewPlay(); }
  const ch = CL.br.ch, L = g.lv || [], names = L.filter(l => l.ch === ch).map(l => l.n), u = g.u && typeof UNIT !== 'undefined' && UNIT[g.u] ? g.u : '', host = clHost();
  const label = ch ? (/^\d/.test(ch) ? clL('Topic ', 'หัวข้อ ') + ch : ch) : clL('these levels', 'ด่านเหล่านี้');
  let body;
  if (!u) body = '<p style="margin:0">' + (host ? clL('Choose which unit this game covers, and each cleared topic will link to real exam-style practice for it.', 'เลือกยูนิตที่เกมนี้ครอบคลุม แล้วแต่ละหัวข้อที่ผ่านจะลิงก์ไปยังการฝึกแบบข้อสอบจริง') : clL('The class owner hasn’t said which unit this game covers yet.', 'เจ้าของห้องยังไม่ได้ระบุยูนิตของเกมนี้')) + '</p>' + (host ? clUnitSelect('cl-gu', g.id, '') : '');
  else {
    const idx = clTopicMatch(u, names), items = idx.map(i => clBridgeTopic(u, i)).filter(Boolean).join(''), seen = new Set(), packs = [];
    idx.forEach(i => (typeof pmtPacks === 'function' ? pmtPacks(u, i) : []).forEach(x => { if (!seen.has(x.qp)){ seen.add(x.qp); packs.push(x); } }));
    const packHtml = packs.length ? '<h2 style="margin:4px 0 0;font-size:1.05rem">' + clL('Real past-paper questions', 'ข้อสอบจริงจากข้อสอบเก่า') + '</h2><ul class="cl-brl">' + packs.map(x => '<li class="cl-brt"><b>' + esc(x.n) + '</b><div class="row" style="gap:8px;flex-wrap:wrap;margin-top:6px"><a class="btn sm" href="' + esc(x.qp) + '" target="_blank" rel="noopener">' + clL('Questions', 'คำถาม') + ' ↗</a>' + (x.ms ? '<a class="btn sm" href="' + esc(x.ms) + '" target="_blank" rel="noopener">' + clL('Mark scheme', 'เฉลย') + ' ↗</a>' : '') + '</div>' + (x.note && !/subtopic/i.test(x.note) ? '<p class="small muted" style="margin:6px 0 0">' + esc(x.note) + '</p>' : '') + '</li>').join('') + '</ul><p class="small muted" style="margin:0">' + clL('Topic question packs from Physics & Maths Tutor, opened on their site.', 'ชุดคำถามตามหัวข้อจาก Physics & Maths Tutor เปิดบนเว็บไซต์ของเขา') + '</p>' : '';
    const nPapers = typeof PAPERS !== 'undefined' && PAPERS[u] ? PAPERS[u].length : 0;
    body = (items ? '<p class="small muted" style="margin:0">' + clL('Matched to the ' + clUnitName(u) + ' topics on this site:', 'จับคู่กับหัวข้อของ ' + clUnitName(u) + ' บนเว็บไซต์นี้:') + '</p><ul class="cl-brl">' + items + '</ul>' + packHtml
      : '<p style="margin:0">' + clL('No single ' + clUnitName(u) + ' topic matches these levels, so here is practice for the whole unit.', 'ไม่มีหัวข้อเดียวใน ' + clUnitName(u) + ' ที่ตรงกับด่านเหล่านี้ จึงแสดงการฝึกทั้งยูนิต') + '</p>') +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-act="cl-br-go" data-k="goto-tq" data-u="' + u + '">' + clL('All ' + U_short(u) + ' topic questions', 'ข้อฝึกทุกหัวข้อของ ' + U_short(u)) + '</button>' + (nPapers ? '<button type="button" class="btn sm" data-act="cl-br-go" data-k="goto-papers" data-u="' + u + '">' + clL('Past papers (' + nPapers + ')', 'ข้อสอบเก่า (' + nPapers + ')') + '</button>' : '') + '</div>' +
      '<p class="small muted" style="margin:0">' + clL('This practice is your own: it uses your private progress on the site, not the class.', 'การฝึกนี้เป็นของคุณเอง ใช้ความก้าวหน้าส่วนตัวบนเว็บไซต์ ไม่ใช่ของห้อง') + '</p>';
  }
  return '<div class="stack cl-v"><button type="button" class="linkbtn small" data-act="cl-br-x" style="align-self:flex-start">‹ ' + clL('Back to the tower', 'กลับไปที่หอคอย') + '</button>' +
    '<section class="card stack cl-bridge"><div class="small muted">' + esc(g.t) + ' · ' + esc(label) + '</div><h1 style="margin:0">' + clL('Now try it exam-style', 'ลองทำแบบข้อสอบ') + '</h1>' +
    '<p style="margin:0">' + clL('The game helps you remember. Exam marks come from applying it to real questions, so finish ' + label + ' with questions in the exam’s own style.', 'เกมช่วยให้จำได้ แต่คะแนนสอบมาจากการนำไปใช้กับคำถามจริง จบ' + label + 'ด้วยคำถามแบบข้อสอบ') + '</p>' + body + '</section></div>';
}
function U_short(u){ const x = typeof UNIT !== 'undefined' && UNIT[u]; return x ? x.l : u; }
function clUnitSelect(cls, gid, cur){
  const subs = typeof SUBJECTS !== 'undefined' ? SUBJECTS : [];
  return '<label class="f cl-usel">' + clL('Unit for exam practice', 'ยูนิตสำหรับฝึกข้อสอบ') + '<select class="' + cls + '"' + (gid ? ' data-v="' + gid + '"' : '') + '><option value="">' + clL('Not set', 'ยังไม่ได้เลือก') + '</option>' +
    subs.map(s => '<optgroup label="' + esc(s.name || s.short) + '">' + s.units.map(u => '<option value="' + u.c + '"' + (u.c === cur ? ' selected' : '') + '>' + esc(u.l + ' · ' + u.n) + '</option>').join('') + '</optgroup>').join('') + '</select></label>';
}

/* ---------- report a question ---------- */
const CL_WHY = [['wrong', 'The answer is wrong', 'คำตอบผิด'], ['unclear', 'The question is unclear', 'คำถามไม่ชัด'], ['typo', 'Typo or formatting', 'พิมพ์ผิดหรือรูปแบบเพี้ยน'], ['other', 'Something else', 'อื่น ๆ']];
function clRepPanel(S, q){
  const R = S.rep, k = clKey(q.q);
  if (S.repd && S.repd.has(k)) return '<p class="small cl-repok" role="status" style="margin:0">' + clL('Thanks. Your report went to the class owner and helpers.', 'ขอบคุณ รายงานถูกส่งถึงเจ้าของห้องและผู้ช่วยแล้ว') + '</p>';
  if (!R) return '';
  return '<section class="card stack cl-rep" aria-label="' + clL('Report this question', 'รายงานคำถามนี้') + '"><b>' + clL('What’s wrong with this question?', 'คำถามนี้มีปัญหาอะไร') + '</b><div class="chips">' +
    CL_WHY.map(w => '<button type="button" class="chip" data-act="cl-rep-why" data-v="' + w[0] + '" aria-pressed="' + (R.why === w[0]) + '">' + clL(w[1], w[2]) + '</button>').join('') + '</div>' +
    '<textarea id="cl-rep-note" rows="2" maxlength="300" placeholder="' + clL('Optional: what should it say? (the owner sees your name)', 'ไม่บังคับ: ควรเป็นอย่างไร (เจ้าของห้องจะเห็นชื่อคุณ)') + '">' + esc(R.note || '') + '</textarea>' +
    '<div class="row" style="gap:8px"><button type="button" class="btn sm primary" data-act="cl-rep-send"' + (R.why ? '' : ' disabled') + '>' + clL('Send report', 'ส่งรายงาน') + '</button><button type="button" class="btn sm ghost" data-act="cl-rep-x">' + clL('Cancel', 'ยกเลิก') + '</button></div></section>';
}
function clFindQ(sid, lv, k){
  const s = CL.sets.find(x => x.id === sid); if (!s) return null;
  if (s.k === 'game'){ const levels = s.lv || []; const tryLv = i => { const qs = (levels[i] || {}).qs || []; const qi = qs.findIndex(q => clKey(q.q) === k); return qi >= 0 ? { s, lv: i, qi, q: qs[qi] } : null; };
    if (lv != null){ const r = tryLv(lv); if (r) return r; } for (let i = 0; i < levels.length; i++){ const r = tryLv(i); if (r) return r; } return null; }
  const qi = (s.qs || []).findIndex(q => clKey(q.q) === k); return qi >= 0 ? { s, lv: null, qi, q: s.qs[qi] } : null;
}
function clAgo(t){ const m = Math.round((Date.now() - (t || 0)) / 60000); return m < 1 ? clL('just now', 'เมื่อสักครู่') : m < 60 ? clL(m + ' min ago', m + ' นาทีที่แล้ว') : m < 1440 ? clL(Math.round(m / 60) + ' h ago', Math.round(m / 60) + ' ชม.ที่แล้ว') : clL(Math.round(m / 1440) + ' d ago', Math.round(m / 1440) + ' วันที่แล้ว'); }
function clRepsHtml(){
  const reps = (CL.reps || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0)); if (!reps.length) return '';
  const groups = new Map(); reps.forEach(r => { const g = r.s + '|' + r.k; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(r); });
  return '<section class="card stack cl-reps"><div class="card-h"><h2>' + clL('Question reports', 'รายงานคำถาม') + ' <span class="cl-badge">' + groups.size + '</span></h2></div><p class="small muted" style="margin:0">' + clL('Students flagged these. Fix the question, or dismiss the report if it’s fine.', 'นักเรียนแจ้งข้อเหล่านี้ แก้ไขคำถาม หรือปิดรายงานถ้าไม่มีปัญหา') + '</p><ul class="cl-repl">' +
    [...groups.values()].map(rs => { const r = rs[0], f = clFindQ(r.s, r.lv, r.k), set = CL.sets.find(x => x.id === r.s);
      const whys = [...new Set(rs.map(x => x.why))].map(w => { const W = CL_WHY.find(x => x[0] === w); return W ? clL(W[1], W[2]) : w; }).join(' · ');
      return '<li><div class="cl-repq">' + esc(clMath(f ? f.q.q : r.q)) + '</div><div class="small"><b>' + esc(whys) + '</b>' + (rs.length > 1 ? ' · ' + clL(rs.length + ' reports', rs.length + ' รายงาน') : '') + '</div>' +
        rs.filter(x => x.note).map(x => '<p class="small cl-repn">“' + esc(x.note) + '” <span class="muted">· ' + esc(x.n || '') + ', ' + clAgo(x.at) + '</span></p>').join('') +
        '<div class="small muted">' + esc(set ? set.t : clL('Deleted set', 'ชุดที่ถูกลบ')) + (f && f.lv != null ? ' · ' + clL('Level ', 'ด่าน ') + (f.lv + 1) : '') + (rs.some(x => x.note) ? '' : ' · ' + esc(rs.map(x => x.n).filter(Boolean).join(', ')) + ', ' + clAgo(r.at)) + '</div>' +
        '<div class="row" style="gap:8px;margin-top:6px">' + (f ? '<button type="button" class="btn sm primary" data-act="cl-rep-fix" data-v="' + esc(r.s + '|' + r.k + '|' + (r.lv == null ? '' : r.lv)) + '">' + clL('Fix question', 'แก้ไขคำถาม') + '</button>' : '<span class="small muted">' + clL('This question was changed or removed.', 'คำถามนี้ถูกแก้ไขหรือลบแล้ว') + '</span>') +
        '<button type="button" class="btn sm ghost" data-act="cl-rep-del" data-v="' + esc(rs.map(x => x.id).join(',')) + '">' + clL('Dismiss', 'ปิดรายงาน') + '</button></div></li>'; }).join('') + '</ul></section>';
}
function clViewFixQ(){
  const X = CL.fixq, f = clFindQ(X.sid, X.lv, X.k);
  if (!f) return '<section class="card stack"><p style="margin:0">' + clL('This question was changed or removed.', 'คำถามนี้ถูกแก้ไขหรือลบแล้ว') + '</p><button type="button" class="btn" data-act="cl-fixq-x">' + clL('Back', 'กลับ') + '</button></section>';
  const q = f.q, mc = Array.isArray(q.a) && q.a.length >= 2;
  return '<section class="card stack cl-fixq"><div class="card-h"><h2>' + clL('Fix question', 'แก้ไขคำถาม') + '</h2><span class="small muted">' + esc(f.s.t) + (f.lv != null ? ' · ' + clL('Level ', 'ด่าน ') + (f.lv + 1) : '') + '</span></div>' +
    '<form class="stack" data-form="cl-fixq">' +
    '<label class="f">' + clL('Question', 'คำถาม') + '<textarea id="fq-q" rows="3" maxlength="600" required>' + esc(q.q) + '</textarea></label>' +
    (mc ? '<fieldset class="cl-fqo"><legend>' + clL('Answers: choose the right one', 'คำตอบ: เลือกข้อที่ถูก') + '</legend>' + q.a.map((a, j) => '<label class="cl-fqa"><input type="radio" name="fq-c" value="' + j + '"' + (j === q.c ? ' checked' : '') + ' aria-label="' + clL('Right answer', 'คำตอบที่ถูก') + '"><input id="fq-a' + j + '" maxlength="240" value="' + esc(a) + '" required></label>').join('') + '</fieldset>'
      : '<label class="f">' + clL('Mark points: one per line, one mark each', 'จุดให้คะแนน: บรรทัดละจุด จุดละคะแนน') + '<textarea id="fq-m" rows="' + Math.max(3, (q.m || []).length + 1) + '" required>' + esc((q.m || []).join('\n')) + '</textarea></label>') +
    '<label class="f">' + clL('Explanation (optional)', 'คำอธิบาย (ไม่บังคับ)') + '<textarea id="fq-e" rows="2" maxlength="600">' + esc(q.e || '') + '</textarea></label>' +
    '<p class="small muted" style="margin:0">' + clL('Formulas can be typed plainly (H2O, v = u + at) or in LaTeX between $ signs. Saving updates it for everyone straight away and closes its reports.', 'พิมพ์สูตรธรรมดาได้ (H2O, v = u + at) หรือ LaTeX ระหว่างเครื่องหมาย $ การบันทึกจะอัปเดตสำหรับทุกคนทันทีและปิดรายงานของข้อนี้') + '</p>' +
    '<div class="row" style="gap:8px"><button class="btn primary" type="submit">' + clL('Save question', 'บันทึกคำถาม') + '</button><button class="btn ghost" type="button" data-act="cl-fixq-x">' + clL('Cancel', 'ยกเลิก') + '</button></div></form></section>';
}

/* ---------- class goal: levels cleared together this week (no ranking) ---------- */
function clGoalStat(){
  const G = CL.goal, wk = clWeek(), key = 'w_' + wk, me = clMe(), mem = Object.keys((CL.cls || {}).m || {});
  const per = CL.scores.filter(s => mem.includes(s.id)).map(s => ({ id: s.id, n: ((s.best || {})[key]) || 0 }));
  const total = per.reduce((a, x) => a + x.n, 0), mine = (per.find(x => x.id === me) || {}).n || 0, helped = per.filter(x => x.n > 0).length;
  const end = new Date(wk + 'T12:00:00'); end.setDate(end.getDate() + 7); const left = Math.max(0, Math.ceil((end - new Date(todayStr() + 'T12:00:00')) / 864e5));
  return { target: G && G.n || 0, total, mine, helped, members: mem.length, left, wk };
}
function clGoalCard(){
  const host = clHost(), S = clGoalStat();
  if (CL.goalEd && host) return '<section class="card stack cl-goal"><b>' + clL('Weekly class goal', 'เป้าหมายประจำสัปดาห์ของห้อง') + '</b><form class="row" data-form="cl-goal" style="gap:8px;flex-wrap:wrap;align-items:flex-end"><label class="f" style="flex:1;min-width:180px">' + clL('Levels to clear together each week', 'จำนวนด่านที่ต้องผ่านร่วมกันต่อสัปดาห์') + '<input id="cl-goal-n" type="number" min="5" max="2000" step="5" value="' + (S.target || Math.max(10, S.members * 5)) + '" required></label><button class="btn primary" type="submit">' + clL('Save goal', 'บันทึกเป้าหมาย') + '</button>' + (S.target ? '<button class="btn ghost" type="button" data-act="cl-goal-off">' + clL('Turn off', 'ปิดเป้าหมาย') + '</button>' : '') + '<button class="btn ghost" type="button" data-act="cl-goal-ed" data-v="">' + clL('Cancel', 'ยกเลิก') + '</button></form>' +
    '<p class="small muted" style="margin:0">' + clL('Counts first clears and due refreshes, from Monday to Sunday. About 5 per member is a steady week. Nobody is ranked; only the class total is shown.', 'นับการผ่านครั้งแรกและการทบทวนที่ถึงกำหนด จันทร์ถึงอาทิตย์ ประมาณ 5 ต่อคนถือว่าสม่ำเสมอ ไม่มีการจัดอันดับ แสดงเฉพาะยอดรวมของห้อง') + '</p></section>';
  if (!S.target) return host ? '<button type="button" class="linkbtn small" data-act="cl-goal-ed" data-v="1" style="align-self:flex-start">+ ' + clL('Set a weekly class goal', 'ตั้งเป้าหมายประจำสัปดาห์ของห้อง') + '</button>' : '';
  const pct = Math.min(100, Math.round(100 * S.total / S.target)), done = S.total >= S.target;
  if (done){ try { const fk = 'clgoal-' + CL.cid + '-' + S.wk; if (!localStorage.getItem(fk)){ localStorage.setItem(fk, '1'); setTimeout(() => clSfx('floor'), 300); CL.goalParty = 1; } } catch(e){} }
  return '<section class="card cl-goal' + (done ? ' won' : '') + '"><div class="cl-goal-h"><div class="grow"><div class="small muted">' + clL('Class goal this week', 'เป้าหมายของห้องสัปดาห์นี้') + '</div><b class="cl-goal-n">' + S.total + ' / ' + S.target + ' ' + clL('levels', 'ด่าน') + '</b></div>' +
    (host ? '<button type="button" class="linkbtn small" data-act="cl-goal-ed" data-v="1">' + clL('Change', 'เปลี่ยน') + '</button>' : '') + '</div>' +
    '<div class="cl-goal-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + S.target + '" aria-valuenow="' + Math.min(S.total, S.target) + '" aria-label="' + clL('Class goal progress', 'ความคืบหน้าเป้าหมายของห้อง') + '"><i style="width:' + pct + '%"></i></div>' +
    '<p class="small" style="margin:6px 0 0">' + (done ? '<b>' + clL('Goal reached. Well done, everyone!', 'ถึงเป้าหมายแล้ว เยี่ยมมากทุกคน!') + '</b> ' : clL((S.target - S.total) + ' to go · ' + S.left + (S.left === 1 ? ' day left' : ' days left'), 'อีก ' + (S.target - S.total) + ' ด่าน · เหลือ ' + S.left + ' วัน') + ' · ') +
      clL('You: ' + S.mine + ' · ' + S.helped + ' of ' + S.members + ' members have helped', 'คุณ: ' + S.mine + ' · ช่วยแล้ว ' + S.helped + ' จาก ' + S.members + ' คน') + '</p>' + (CL.goalParty && typeof confetti === 'function' ? (CL.goalParty = 0, (() => { try { SFX.last.win = Date.now(); } catch(e){} })(), confetti('var(--brass)')) : '') + '</section>';
}
/* ---------- manage (owner/helpers): select many, delete at once, rename, hide/show ---------- */
function clViewManage(){
  const M = CL.mng, sel = M.sel, all = CL.sets.slice().sort((a, b) => ((a.k === 'game' ? 0 : 1) - (b.k === 'game' ? 0 : 1)) || String(a.g || '').localeCompare(String(b.g || ''), undefined, { numeric: true }) || String(a.t).localeCompare(String(b.t), undefined, { numeric: true }));
  [...sel].forEach(id => { if (!all.some(x => x.id === id)) sel.delete(id); });
  const n = sel.size, dis = n && !M.busy ? '' : ' disabled';
  const kind = x => x.k === 'game' ? clL('Game', 'เกม') + ' · ' + (x.lv || []).length + ' ' + clL('levels', 'ด่าน') : (x.g ? x.g + ' · ' : '') + (x.qs || []).length + ' ' + clL('questions', 'ข้อ') + ' · ' + (x.k === 'qf' ? clL('quick-fire', 'ปรนัย') : x.k === 'laq' ? clL('long answers', 'คำถามยาว') : x.k === 'rc' ? clL('written', 'เขียนตอบ') : clL('own set', 'ชุดที่เขียนเอง'));
  return clRepsHtml() + '<section class="card stack cl-mng"><div class="card-h"><h2>' + clL('Manage games and sets', 'จัดการเกมและชุด') + '</h2><button type="button" class="btn sm primary" data-act="cl-mng-x">' + clL('Done', 'เสร็จ') + '</button></div>' +
    '<div class="cl-mbar"><button type="button" class="btn sm" data-act="cl-m-all">' + (n && n === all.length ? clL('Clear selection', 'ยกเลิกการเลือก') : clL('Select all', 'เลือกทั้งหมด')) + '</button>' +
      '<span class="small muted grow" aria-live="polite">' + (M.busy ? esc(M.busy) : n + ' ' + clL('selected', 'รายการที่เลือก')) + '</span>' +
      '<button type="button" class="btn sm" data-act="cl-m-hide" data-v="1"' + dis + '>' + clL('Hide', 'ซ่อน') + '</button><button type="button" class="btn sm" data-act="cl-m-hide" data-v=""' + dis + '>' + clL('Show', 'แสดง') + '</button>' +
      '<button type="button" class="btn sm cl-del" data-act="cl-m-del"' + dis + '>' + clL('Delete', 'ลบ') + (n ? ' ' + n : '') + '</button></div>' +
    (all.length ? '<ul class="cl-mlist">' + all.map(x => { const on = sel.has(x.id), ed = M.ren === x.id;
      return '<li class="' + (on ? 'on' : '') + (x.h ? ' hid' : '') + '"><button type="button" class="cl-box' + (on ? ' on' : '') + '" data-act="cl-m-sel" data-v="' + x.id + '" aria-pressed="' + on + '" aria-label="' + esc(clL('Select ', 'เลือก ') + x.t) + '">' + (on ? '✓' : '') + '</button>' +
        (ed ? '<form class="row grow" data-form="cl-ren" data-v="' + x.id + '" style="gap:6px;flex-wrap:wrap;grid-column:2"><input id="cl-ren-t" maxlength="80" value="' + esc(x.t) + '" style="flex:1;min-width:140px" aria-label="' + clL('New name', 'ชื่อใหม่') + '"><button class="btn sm primary" type="submit">' + clL('Save', 'บันทึก') + '</button><button class="btn sm" type="button" data-act="cl-m-ren" data-v="">' + clL('Cancel', 'ยกเลิก') + '</button></form>'
          : '<span class="cl-mname"><span><b>' + esc(x.t) + '</b>' + (x.h ? ' <span class="pill">' + clL('Hidden', 'ซ่อนอยู่') + '</span>' : '') + '</span><span class="small muted">' + esc(kind(x)) + '</span>' + (x.k === 'game' ? clUnitSelect('cl-gu', x.id, x.u || '') : '') + '</span><span class="cl-mact"><button type="button" class="linkbtn small" data-act="cl-m-ren" data-v="' + x.id + '">' + clL('Rename', 'เปลี่ยนชื่อ') + '</button><button type="button" class="linkbtn small" data-act="cl-m-h1" data-v="' + x.id + '">' + (x.h ? clL('Show', 'แสดง') : clL('Hide', 'ซ่อน')) + '</button></span>') + '</li>'; }).join('') + '</ul>'
      : '<p class="muted" style="margin:0">' + clL('Nothing here yet.', 'ยังไม่มีอะไร') + '</p>') +
    '<p class="small muted" style="margin:0">' + clL('Hidden games and sets stay in the class, but students don’t see them until you show them. Deleting removes them for everyone and can’t be undone. Points already earned stay on the leaderboard.', 'เกมและชุดที่ซ่อนยังอยู่ในห้อง แต่นักเรียนจะไม่เห็นจนกว่าคุณจะแสดง การลบจะลบสำหรับทุกคนและย้อนกลับไม่ได้ คะแนนที่ได้ไปแล้วยังอยู่ในอันดับ') + '</p></section>';
}
function clViewEdit(){
  const E = CL.edit, p = clParse(E.txt);
  return '<section class="card stack cl-edit"><div class="card-h"><h2>' + (E.id === 'new' ? clL('New question set', 'ชุดคำถามใหม่') : clL('Edit question set', 'แก้ไขชุดคำถาม')) + '</h2></div>' +
    '<label class="f">' + clL('Title', 'ชื่อชุด') + '<input id="cl-st" maxlength="80" value="' + esc(E.t || '') + '" placeholder="' + clL('e.g. Integration by parts', 'เช่น Integration by parts') + '"></label>' +
    '<label class="f">' + clL('Questions', 'คำถาม') + '<textarea id="cl-sq" rows="14" spellcheck="false" placeholder="Q: What is $\\frac{d}{dx}\\sin x$?\n* $\\cos x$\n- $-\\cos x$\n- $\\sin x$\nE: The derivative of sine is cosine.">' + esc(E.txt || '') + '</textarea></label>' +
    '<p class="small muted" style="margin:0">' + clL('Start each question with Q:. For multiple choice, put each answer on its own line starting with - and mark the right one with * instead. For a written-answer question, list the mark points on lines starting with + (players tick the points they got). Add E: for an optional explanation and use $…$ for maths. Up to 4 choices, 12 mark points and 60 questions.', 'ขึ้นต้นคำถามด้วย Q: สำหรับปรนัย ใส่คำตอบแต่ละข้อขึ้นต้นด้วย - และใช้ * สำหรับข้อที่ถูก สำหรับคำถามเขียนตอบ ใส่จุดให้คะแนนขึ้นต้นด้วย + (ผู้เล่นติ๊กจุดที่ตอบได้) เพิ่ม E: สำหรับคำอธิบาย และใช้ $…$ สำหรับคณิตศาสตร์ สูงสุด 4 ตัวเลือก 12 จุดให้คะแนน และ 60 ข้อ') + '</p>' +
    '<p class="small" style="margin:0" data-cl-sum>' + clEditSum(p) + '</p>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-act="cl-save-set">' + clL('Save set', 'บันทึกชุด') + '</button><button type="button" class="btn" data-act="cl-edit" data-v="">' + clL('Cancel', 'ยกเลิก') + '</button>' + (E.id !== 'new' ? '<button type="button" class="linkbtn small cl-danger" data-act="cl-del-set" data-v="' + E.id + '">' + clL('Delete set', 'ลบชุด') + '</button>' : '') + '</div></section>';
}
function clEditSum(p){ return '<b>' + p.qs.length + '</b> ' + clL('questions ready', 'ข้อพร้อมใช้') + (p.errs.length ? ' · <span class="cl-errl">' + esc(p.errs.slice(0, 3).join(' ')) + '</span>' : ''); }
document.addEventListener('input', e => { if (e.target && e.target.id === 'cl-sq' && CL.edit){ CL.edit.txt = e.target.value; const s = document.querySelector('[data-cl-sum]'); if (s) s.innerHTML = clEditSum(clParse(e.target.value)); } if (e.target && e.target.id === 'cl-st' && CL.edit) CL.edit.t = e.target.value; });

/* ---------- solo practice ---------- */
function clViewSolo(){ const h = clViewSolo0(), S = CL.solo, q = S && S.qs[S.i]; if (!q) return h; const pn = clRepPanel(S, q); return pn ? h.replace(/<\/div>$/, pn + '</div>') : h; }
function clViewSolo0(){
  const S = CL.solo, q = S.qs[S.i];
  if (!q && S.lvi != null) return clViewLvDone(S);
  if (!q){
    const pct = S.mt ? Math.round(100 * S.mk / S.mt) : 0;
    return '<div class="stack cl-v"><section class="card stack cl-done">' + (S.party ? '' : (S.party = 1, typeof confetti === 'function' && pct >= 70 ? confetti('var(--primary)') : '')) + '<h1 style="margin:0">' + (pct === 100 ? clL('Perfect!', 'เต็ม!') : pct >= 70 ? clL('Great work', 'เยี่ยมมาก') : clL('Set finished', 'จบชุดแล้ว')) + '</h1>' +
      '<div class="cl-big"><div><b>' + S.mk + '/' + S.mt + '</b><span>' + clL('marks', 'คะแนนเก็บ') + '</span></div><div><b>+' + S.pts + '</b><span>' + clL('points', 'คะแนน') + '</span></div><div><b>' + (S.res ? S.res.st : '…') + '🔥</b><span>' + clL('day streak', 'วันต่อเนื่อง') + '</span></div></div>' +
      (S.res && S.res.nb.length ? '<p style="margin:0">' + clL('New badge: ', 'เหรียญใหม่: ') + S.res.nb.map(b => '<span class="pill good">' + esc(clL(CL_BADGES[b][0], CL_BADGES[b][1])) + '</span>').join(' ') + '</p>' : '') +
      (S.miss.length ? '<details class="cl-miss"><summary>' + clL('Questions to look at again', 'ข้อที่ควรทบทวน') + ' (' + S.miss.length + ')</summary><ul class="uni-mini">' + S.miss.map(x => '<li><span>' + esc(clMath(x)) + '</span></li>').join('') + '</ul></details>' : '') +
      (S.saveErr ? '<p class="small cl-errl" style="margin:0">' + esc(S.saveErr) + '</p>' : '') +
      (S.fix != null ? (() => { const g = CL.sets.find(x => x.id === S.gid), left = g ? clMissFor(g, S.fix === '\u0000' ? null : S.fix).length : 0; return '<p style="margin:0">' + (left ? clL(left + ' still to fix. Get a question right twice to clear it.', 'เหลือ ' + left + ' ข้อ ตอบถูก 2 ครั้งเพื่อเคลียร์') : clL('All mistakes here are fixed.', 'แก้ข้อผิดที่นี่ครบแล้ว')) + '</p><div class="row" style="gap:8px;flex-wrap:wrap;justify-content:center">' + (left ? '<button type="button" class="btn primary" data-act="cl-fix" data-v="' + esc(S.fix) + '">' + clL('Fix more', 'แก้ต่อ') + '</button>' : '') + '<button type="button" class="btn' + (left ? '' : ' primary') + '" data-act="cl-solo-x">' + clL('Back to the tower', 'กลับไปที่หอคอย') + '</button></div></section></div>'; })() :
      '<div class="row" style="gap:8px;flex-wrap:wrap;justify-content:center"><button type="button" class="btn primary" data-act="cl-solo" data-v="' + S.sid + '">' + clL('Play again', 'เล่นอีกครั้ง') + '</button><button type="button" class="btn" data-act="cl-solo-x">' + clL('Back to class', 'กลับห้องเรียน') + '</button><button type="button" class="btn ghost" data-act="cl-tab" data-v="board">' + clL('Leaderboard', 'อันดับ') + '</button></div></section></div>');
  }
  const top = '<div class="stack cl-v cl-play"><div class="row" style="justify-content:space-between;align-items:center"><button type="button" class="linkbtn small" data-act="cl-solo-x">✕ ' + clL('Stop', 'หยุด') + '</button><span class="small muted">' + (S.lvn ? esc(S.lvn) + ' · ' : '') + (S.i + 1) + ' / ' + S.qs.length + ' · ' + S.pts + ' ' + clL('pts', 'คะแนน') + (S.run > 1 ? ' · ' + S.run + clL(' in a row', ' ติดกัน') : '') + '</span>' + (S.rep || (S.repd && S.repd.has(clKey(q.q))) ? '' : '<button type="button" class="linkbtn small cl-replink" data-act="cl-rep" title="' + clL('Report a problem with this question', 'รายงานปัญหาของคำถามนี้') + '">⚑ ' + clL('Report', 'รายงาน') + '</button>') + '</div>' +
    '<div class="cl-prog"><i style="width:' + (100 * S.i / S.qs.length) + '%"></i></div>' + '<section class="card cl-q"><p class="cl-qt">' + esc(clMath(q.q)) + '</p>' + (q.r ? '<p class="small muted" style="margin:6px 0 0">' + q.m.length + ' ' + clL(q.m.length === 1 ? 'mark' : 'marks', 'คะแนน') + '</p>' : '') + '</section>';
  if (q.r){
    if (!S.reveal) return top + '<textarea id="cl-rc" class="cl-rc" rows="4" placeholder="' + clL('Type your answer, or answer in your head…', 'พิมพ์คำตอบ หรือคิดในใจ…') + '">' + esc(S.typed || '') + '</textarea><button type="button" class="btn primary cl-big-btn" data-act="cl-rc-show">' + clL('Show the mark scheme', 'ดูเฉลย') + '</button></div>';
    const got = S.tick.size;
    if (q.m.length === 1 && !S.done) return top + (S.typed ? '<section class="card cl-mine"><div class="small muted">' + clL('Your answer', 'คำตอบของคุณ') + '</div><p style="margin:2px 0 0">' + esc(S.typed) + '</p></section>' : '') +
      '<section class="card cl-flip"><div class="small muted">' + clL('Answer', 'คำตอบ') + '</div><p class="cl-qt" style="margin:4px 0 0">' + esc(clMath(q.m[0])) + '</p>' + (q.e ? '<p class="small" style="margin:8px 0 0">' + esc(clMath(q.e)) + '</p>' : '') + '</section>' +
      '<div class="cl-two"><button type="button" class="btn cl-big-btn cl-no" data-act="cl-rc-one" data-v="0">' + clL('Not yet', 'ยังไม่ได้') + '</button><button type="button" class="btn primary cl-big-btn" data-act="cl-rc-one" data-v="1">' + clL('Got it', 'ได้แล้ว') + '</button></div></div>';
    return top + (S.typed ? '<section class="card cl-mine"><div class="small muted">' + clL('Your answer', 'คำตอบของคุณ') + '</div><p style="margin:2px 0 0">' + esc(S.typed) + '</p></section>' : '') +
      '<p class="small muted" style="margin:0">' + (S.done ? '' : clL('Tick each point you got' + (S.typed ? ' (we ticked the ones that match your words; check them)' : '') + '.', 'ติ๊กจุดที่คุณตอบได้' + (S.typed ? ' (ระบบติ๊กให้ตามคำที่ตรงกัน โปรดตรวจ)' : ''))) + '</p>' +
      '<ul class="cl-mk">' + q.m.map((m, j) => '<li><button type="button" class="cl-mkb' + (S.tick.has(j) ? ' on' : '') + '" data-act="cl-rc-tick" data-v="' + j + '"' + (S.done ? ' disabled' : '') + ' aria-pressed="' + S.tick.has(j) + '"><span class="cl-box" aria-hidden="true">' + (S.tick.has(j) ? '✓' : '') + '</span><span class="grow">' + esc(clMath(m)) + '</span></button></li>').join('') + '</ul>' +
      (q.e ? '<p class="small" style="margin:0">' + esc(clMath(q.e)) + '</p>' : '') +
      (S.done ? '<section class="card stack cl-fb ' + (got === q.m.length ? 'ok' : got ? '' : 'bad') + '"><b>' + (got === q.m.length ? clL('Full marks! +', 'ได้เต็ม! +') + S.last : got ? clL(got + ' of ' + q.m.length + ' marks · +', 'ได้ ' + got + ' จาก ' + q.m.length + ' · +') + S.last : clL('No marks this time.', 'ครั้งนี้ยังไม่ได้คะแนน')) + '</b><button type="button" class="btn primary" data-act="cl-solo-next" style="align-self:flex-start">' + (S.i + 1 < S.qs.length ? clL('Next', 'ถัดไป') : clL('Finish', 'จบ')) + '</button></section>'
        : '<button type="button" class="btn primary cl-big-btn" data-act="cl-rc-done">' + clL('I got ', 'ฉันได้ ') + got + '/' + q.m.length + '</button>') + '</div>';
  }
  const picked = S.pick != null;
  return top + '<div class="cl-ans">' + q.o.map((o, j) => { const cls = picked ? (o.k === q.c ? ' ok' : j === S.pick ? ' bad' : ' dim') : '';
      return '<button type="button" class="cl-a' + cls + '" style="--c:' + CL_COL[j] + '" data-act="cl-solo-a" data-v="' + j + '"' + (picked ? ' disabled' : '') + '><span class="cl-shp" aria-hidden="true">' + CL_SHP[j] + '</span><span class="grow">' + esc(clMath(o.a)) + '</span></button>'; }).join('') + '</div>' +
    (picked ? '<section class="card stack cl-fb ' + (S.right ? 'ok' : 'bad') + '"><b>' + (S.right ? clL('Correct! +', 'ถูก! +') + S.last : clL('Not quite.', 'ยังไม่ถูก')) + '</b>' + (q.e ? '<p style="margin:0">' + esc(clMath(q.e)) + '</p>' : '') + '<button type="button" class="btn primary" data-act="cl-solo-next" style="align-self:flex-start">' + (S.i + 1 < S.qs.length ? clL('Next', 'ถัดไป') : clL('Finish', 'จบ')) + '</button></section>' : '') + '</div>';
}
function clViewLvDone(S){
  const pct = S.mt ? Math.round(100 * S.mk / S.mt) : 0, n = clStars(pct), g = CL.sets.find(x => x.id === S.gid), L = g ? g.lv : [], nx = S.lvi + 1 < L.length ? S.lvi + 1 : -1;
  const unlocked = nx >= 0 && n >= 1 && S.prev < 1;
  if (!S.snd){ S.snd = 1; const ch = L[S.lvi] && L[S.lvi].ch, best = clMyScore().best || {}, floor = n >= 1 && S.prev < 1 && L.every((l, i) => l.ch !== ch || i === S.lvi || clStars(best[clLvKey(S.gid, i)]) >= 1);
    if (n) clSfx('stars', n); else clSfx('no');
    if (floor) setTimeout(() => clSfx('floor'), 380 * n + 250); else if (unlocked) setTimeout(() => clSfx('unlock'), 380 * n + 200);
    if (unlocked) CL.pop = S.gid + ':' + nx; }
  return '<div class="stack cl-v"><section class="card stack cl-done">' + (S.party ? '' : (S.party = 1, (() => { try { SFX.last.win = Date.now(); } catch(e){} })(), typeof confetti === 'function' && n >= 1 ? confetti('var(--primary)') : '')) +
    '<div class="small muted">' + clL('Level ', 'ด่าน ') + (S.lvi + 1) + ' · ' + esc(S.lvn || '') + '</div>' + clStarRow(n, true) +
    '<h1 style="margin:0">' + (n === 3 ? clL('Perfect!', 'สมบูรณ์แบบ!') : n === 2 ? clL('Great work', 'เยี่ยมมาก') : n === 1 ? clL('Level cleared', 'ผ่านด่านแล้ว') : clL('Not quite yet', 'ยังไม่ผ่าน')) + '</h1>' +
    '<p style="margin:0">' + S.mk + '/' + S.mt + ' ' + clL('marks', 'คะแนนเก็บ') + ' (' + pct + '%) · +' + S.pts + ' ' + clL('points', 'คะแนน') + (S.half ? ' <span class="small muted">(' + clL('half points for a replay', 'รีเพลย์ได้คะแนนครึ่งหนึ่ง') + ')</span>' : '') + '</p>' +
    (S.shine ? '<p class="cl-unlock"><b>' + clL('Refreshed!', 'ทบทวนแล้ว!') + '</b> ' + clL('This level shines again. Next refresh in a longer gap.', 'ด่านนี้กลับมาเงางาม ครั้งต่อไปจะห่างขึ้น') + '</p>' : '') +
    (n === 0 ? '<p class="small muted" style="margin:0">' + clL('You need 70% to earn a star and unlock the next level.', 'ต้องได้ 70% เพื่อรับดาวและปลดล็อกด่านถัดไป') + '</p>' : n < 3 ? '<p class="small muted" style="margin:0">' + clL(n === 1 ? 'Get 85% for two stars.' : 'Get 100% for three stars.', n === 1 ? 'ได้ 85% เพื่อรับ 2 ดาว' : 'ได้ 100% เพื่อรับ 3 ดาว') + '</p>' : '') +
    (() => { const ch = L[S.lvi] && L[S.lvi].ch, best = clMyScore().best || {}, fl = n >= 1 && S.prev < 1 && L.every((l, i) => l.ch !== ch || i === S.lvi || clStars(best[clLvKey(S.gid, i)]) >= 1);
      return fl ? '<section class="cl-brcta"><b>' + clL('Topic complete!', 'จบหัวข้อแล้ว!') + '</b><span class="small">' + clL('Now try it the way the exam asks it.', 'ลองทำแบบที่ข้อสอบถาม') + '</span><button type="button" class="btn sm primary" data-act="cl-br" data-v="' + esc(ch || '') + '">' + clL('Exam practice', 'ฝึกแบบข้อสอบ') + '</button></section>' : ''; })() +
    (S.goalUp && CL.goal && CL.goal.n ? (() => { const G2 = clGoalStat(); return '<p class="small muted" style="margin:0">' + clL('Class goal: ' + G2.total + ' / ' + G2.target + ' levels this week (you added 1).', 'เป้าหมายห้อง: ' + G2.total + ' / ' + G2.target + ' ด่านสัปดาห์นี้ (คุณเพิ่ม 1)') + '</p>'; })() : '') +
    (unlocked ? '<p class="cl-unlock"><b>' + clL('Level ' + (nx + 1) + ' unlocked: ', 'ปลดล็อกด่าน ' + (nx + 1) + ': ') + '</b>' + esc(L[nx].n) + '</p>' : '') +
    (S.res && S.res.nb.length ? '<p style="margin:0">' + clL('New badge: ', 'เหรียญใหม่: ') + S.res.nb.map(b => '<span class="pill good">' + esc(clL(CL_BADGES[b][0], CL_BADGES[b][1])) + '</span>').join(' ') + '</p>' : '') +
    (S.miss.length ? '<details class="cl-miss"><summary>' + clL('Questions to look at again', 'ข้อที่ควรทบทวน') + ' (' + S.miss.length + ')</summary><ul class="uni-mini">' + S.miss.map(x => '<li><span>' + esc(clMath(x)) + '</span></li>').join('') + '</ul></details>' : '') +
    (S.saveErr ? '<p class="small cl-errl" style="margin:0">' + esc(S.saveErr) + '</p>' : '') +
    '<div class="row" style="gap:8px;flex-wrap:wrap;justify-content:center">' + (nx >= 0 && (n >= 1 || S.prev >= 1) ? '<button type="button" class="btn primary" data-act="cl-lv" data-v="' + nx + '">' + clL('Next level', 'ด่านถัดไป') + '</button>' : '') +
      '<button type="button" class="btn' + (n < 1 ? ' primary' : '') + '" data-act="cl-lv" data-v="' + S.lvi + '">' + clL('Play again', 'เล่นอีกครั้ง') + '</button><button type="button" class="btn ghost" data-act="cl-solo-x">' + clL('Back to the map', 'กลับไปที่แผนที่') + '</button></div></section></div>';
}
function clPrep(q){ if ((Array.isArray(q.m) && q.m.length > 0)) return { q: q.q, e: q.e, m: q.m, r: 1 }; const o = clShuffle(q.a.map((a, k) => ({ a, k }))); return { q: q.q, e: q.e, c: q.c, o }; }
/* pre-tick mark points whose key words appear in what the student typed */
const CL_STOP = new Set('the a an and or of to in on for with by from at as is are be been was were it its this that these those which into than then so can may also more most less their there they them not no all any each other such some only very will would has have had do does did use used using allows allow'.split(' '));
function clWords(t){ return String(t || '').toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !CL_STOP.has(w)).map(w => w.replace(/(ies)$/, 'y').replace(/(es|s)$/, '')); }
function clAutoTick(typed, pts){ const have = new Set(clWords(typed)); const out = new Set(); if (!have.size) return out; pts.forEach((p, j) => { const w = [...new Set(clWords(p))]; if (!w.length) return; const hit = w.filter(x => have.has(x)).length; if (hit / w.length >= 0.5) out.add(j); }); return out; }
/* ---------- live quiz ---------- */
const CL_LT = 20; // seconds per question
function clViewLive(){
  const L = CL.live, set0 = CL.sets.find(s => s.id === L.sid), set = set0 ? { ...set0, qs: clMcq(set0) } : null, host = clHost(), me = clMe();
  const mine = CL.ans.find(a => a.id === me && a.rid === L.rid), players = CL.ans.filter(a => a.rid === L.rid);
  const top = players.slice().sort((a, b) => (b.tot || 0) - (a.tot || 0));
  const lb = n => '<ol class="cl-lb">' + top.slice(0, n).map((a, i) => '<li' + (a.id === me ? ' class="me"' : '') + '><span class="cl-rk">' + (i + 1) + '</span><span class="grow">' + esc(a.n || '') + '</span><b>' + (a.tot || 0).toLocaleString() + '</b></li>').join('') + '</ol>';
  const head = '<div class="row" style="justify-content:space-between;align-items:center"><span class="cl-livetag"><span class="cl-dot"></span>' + clL('Live', 'สด') + ' · ' + esc(L.title || '') + '</span>' + (host ? '<button type="button" class="linkbtn small" data-act="cl-live-end">' + clL('End quiz', 'จบควิซ') + '</button>' : '<button type="button" class="linkbtn small" data-act="cl-live-leave">' + clL('Leave', 'ออก') + '</button>') + '</div>';
  if (!set) return '<div class="stack cl-v">' + head + '<div class="card"><p class="muted" style="margin:0">' + clL('Loading questions…', 'กำลังโหลดคำถาม…') + '</p></div></div>';
  if (L.st === 'lobby') return '<div class="stack cl-v cl-play">' + head + '<section class="card stack cl-lobby"><h1 style="margin:0">' + esc(L.title || set.t) + '</h1><p class="muted" style="margin:0">' + (set.qs || []).length + ' ' + clL('questions · ', 'ข้อ · ') + CL_LT + clL(' seconds each. Faster right answers score more.', ' วินาทีต่อข้อ ตอบถูกเร็วได้คะแนนมากกว่า') + '</p>' +
      '<div class="cl-players">' + players.map(a => '<span class="cl-pl">' + esc(a.n || '') + '</span>').join('') + (players.length ? '' : '<span class="small muted">' + clL('Waiting for players…', 'รอผู้เล่น…') + '</span>') + '</div>' +
      (host ? '<button type="button" class="btn primary" data-act="cl-live-next"' + (players.length ? '' : ' disabled') + '>' + clL('Start', 'เริ่ม') + ' (' + players.length + ')</button>' + (mine ? '' : '<button type="button" class="linkbtn small" data-act="cl-live-in">' + clL('Play as well', 'เล่นด้วย') + '</button>') : mine ? '<p style="margin:0"><b>' + clL('You’re in!', 'คุณเข้าร่วมแล้ว!') + '</b> ' + clL('Wait for the host to start.', 'รอให้ผู้จัดเริ่มเกม') + '</p>' : '<button type="button" class="btn primary" data-act="cl-live-in">' + clL('Join the quiz', 'เข้าร่วมควิซ') + '</button>') + '</section></div>';
  if (L.st === 'end'){
    const pod = top.slice(0, 3); setTimeout(clLiveSave, 0);
    return '<div class="stack cl-v cl-play">' + head + '<section class="card stack cl-done">' + (CL.lv && !CL.lv.party ? (CL.lv.party = 1, typeof confetti === 'function' ? confetti('var(--primary)') : '') : '') + '<h1 style="margin:0">' + clL('Final results', 'ผลสุดท้าย') + '</h1>' +
      '<div class="cl-pod">' + [1, 0, 2].map(i => pod[i] ? '<div class="p' + (i + 1) + '"><span class="grow">' + esc(pod[i].n || '') + '</span><b>' + (pod[i].tot || 0).toLocaleString() + '</b><i>' + (i + 1) + '</i></div>' : '').join('') + '</div>' + lb(10) +
      (mine && CL.lv && CL.lv.saved ? '<p class="small muted" style="margin:0">' + clL('Your points were added to the class leaderboard.', 'เพิ่มคะแนนของคุณในอันดับของห้องแล้ว') + '</p>' : '') +
      '<button type="button" class="btn" data-act="cl-live-leave" style="align-self:flex-start">' + clL('Back to class', 'กลับห้องเรียน') + '</button>' + (host ? '<button type="button" class="linkbtn small" data-act="cl-live-close">' + clL('Close the quiz for everyone', 'ปิดควิซสำหรับทุกคน') + '</button>' : '') + '</section></div>';
  }
  const q = (set.qs || [])[L.qi]; if (!q) return '<div class="stack cl-v">' + head + '</div>';
  const rev = L.st === 'rev', answered = players.filter(a => a.qi === L.qi).length, my = mine && mine.qi === L.qi ? mine : null;
  const left = Math.max(0, CL_LT - Math.floor((Date.now() - (CL.lv && CL.lv.shown || Date.now())) / 1000));
  return '<div class="stack cl-v cl-play">' + head + '<div class="row" style="justify-content:space-between"><span class="small muted">' + clL('Question ', 'ข้อ ') + (L.qi + 1) + ' / ' + set.qs.length + '</span><span class="small muted">' + answered + '/' + players.length + ' ' + clL('answered', 'ตอบแล้ว') + '</span></div>' +
    (rev ? '' : '<div class="cl-timer"><i style="animation-duration:' + CL_LT + 's;animation-delay:-' + Math.min(CL_LT, (Date.now() - (CL.lv && CL.lv.shown || Date.now())) / 1000).toFixed(2) + 's"></i></div>') +
    '<section class="card cl-q"><p class="cl-qt">' + esc(clMath(q.q)) + '</p></section>' +
    '<div class="cl-ans">' + q.a.map((a, j) => { const cls = rev ? (j === q.c ? ' ok' : my && my.a === j ? ' bad' : ' dim') : my ? (my.a === j ? ' sel' : ' dim') : '';
      return '<button type="button" class="cl-a' + cls + '" style="--c:' + CL_COL[j] + '" data-act="cl-live-a" data-v="' + j + '"' + (rev || my || !mine || host && !mine ? ' disabled' : '') + '><span class="cl-shp" aria-hidden="true">' + CL_SHP[j] + '</span><span class="grow">' + esc(clMath(a)) + '</span>' + (rev ? '<span class="small">' + players.filter(p => p.qi === L.qi && p.a === j).length + '</span>' : '') + '</button>'; }).join('') + '</div>' +
    (rev ? '<section class="card stack cl-fb ' + (my && my.ok ? 'ok' : 'bad') + '">' + (mine ? '<b>' + (my && my.ok ? clL('Correct! +', 'ถูก! +') + my.pts : my ? clL('Not this time.', 'ครั้งนี้ยังไม่ถูก') : clL('No answer.', 'ไม่ได้ตอบ')) + '</b>' : '') + (q.e ? '<p style="margin:0">' + esc(clMath(q.e)) + '</p>' : '') + lb(5) + '</section>'
      : my ? '<p class="small muted" style="margin:0;text-align:center">' + clL('Answer locked in. Waiting for the others…', 'ล็อกคำตอบแล้ว รอคนอื่น…') + '</p>' : !mine && !host ? '<button type="button" class="btn primary" data-act="cl-live-in" style="align-self:center">' + clL('Join the quiz', 'เข้าร่วมควิซ') + '</button>' : '') +
    (host ? '<div class="row" style="gap:8px">' + (rev ? '<button type="button" class="btn primary" data-act="cl-live-next">' + (L.qi + 1 < set.qs.length ? clL('Next question', 'ข้อถัดไป') : clL('Show final results', 'แสดงผลสุดท้าย')) + '</button>' : '<button type="button" class="btn primary" data-act="cl-live-rev">' + clL('Reveal answer', 'เฉลย') + '</button>') + '</div>' : '') + '</div>';
}
let CL_TICK = null;
function clTick(){ clearInterval(CL_TICK); CL_TICK = setInterval(() => {
  if (route() === 'class' && CL.live && CL.live.st === 'q' && CL.lv){ const left = CL_LT - Math.floor((Date.now() - (CL.lv.shown || Date.now())) / 1000), tk = CL.live.qi + ':' + left; if (left >= 1 && left <= 5 && CL.lv.tk !== tk){ CL.lv.tk = tk; clSfx('tick'); } }
  if (route() !== 'class' || !CL.live || CL.live.st !== 'q' || !CL.lv || !clHost() || CL.lv.auto === CL.live.qi) return;
  const P = CL.ans.filter(a => a.rid === CL.live.rid), all = P.length && P.every(a => a.qi === CL.live.qi);
  if (all || Date.now() - (CL.lv.shown || 0) > (CL_LT + 1) * 1000){ CL.lv.auto = CL.live.qi; clLive({ st: 'rev' }); }
}, 700); }
async function clLive(patch){ try { await clF().updateDoc(clRef('classes', CL.cid, 'live', 'now'), patch); } catch(e){ toast(clErr(e)); } }
async function clMyAns(d){ try { await clF().setDoc(clRef('classes', CL.cid, 'live', 'now', 'ans', clMe()), d); } catch(e){ toast(clErr(e)); } }

/* ---------- leaderboard and people ---------- */
function clViewBoard(){
  const wk = clWeek(), mode = CL.bm === 'all' ? 'all' : 'wk', me = clMe();
  const rows = CL.scores.map(s => ({ ...s, v: mode === 'all' ? (s.pts || 0) : ((s.wk || {})[wk] || 0), stNow: s.last === todayStr() || s.last === clYest() ? s.st || 0 : 0 })).filter(r => r.v > 0 || r.id === me).sort((a, b) => b.v - a.v);
  return '<section class="card stack"><div class="card-h"><h2>' + clL('Leaderboard', 'อันดับ') + '</h2><div class="chips"><button type="button" class="chip" data-act="cl-bm" data-v="wk" aria-pressed="' + (mode === 'wk') + '">' + clL('This week', 'สัปดาห์นี้') + '</button><button type="button" class="chip" data-act="cl-bm" data-v="all" aria-pressed="' + (mode === 'all') + '">' + clL('All time', 'ทั้งหมด') + '</button></div></div>' +
    (rows.length ? '<ol class="cl-lb big">' + rows.map((r, i) => '<li' + (r.id === me ? ' class="me"' : '') + '><span class="cl-rk' + (i < 3 && r.v ? ' m' + (i + 1) : '') + '">' + (i + 1) + '</span><span class="grow"><b>' + esc(r.n || '') + '</b>' + (r.b && r.b.length ? '<span class="cl-bdg">' + r.b.slice(-4).map(b => CL_BADGES[b] ? '<span title="' + esc(clL(CL_BADGES[b][0], CL_BADGES[b][1])) + '">' + ({ first: '🎯', perfect: '💯', streak3: '🔥', streak7: '⚡', live1: '🏆', pts500: '⭐', pts2000: '🌟' }[b] || '') + '</span>' : '').join('') + '</span>' : '') + '</span><span class="small muted">' + (r.stNow ? r.stNow + '🔥' : '') + '</span><b>' + r.v.toLocaleString() + '</b></li>').join('') + '</ol>'
      : '<p class="muted" style="margin:0">' + clL('No points yet this week. Practise a set to get on the board.', 'สัปดาห์นี้ยังไม่มีคะแนน ฝึกสักชุดเพื่อขึ้นอันดับ') + '</p>') +
    '<p class="small muted" style="margin:0">' + clL('The weekly board resets every Monday. Only members of this class can see it.', 'อันดับประจำสัปดาห์รีเซ็ตทุกวันจันทร์ เฉพาะสมาชิกห้องนี้เท่านั้นที่เห็น') + '</p></section>' +
    '<section class="card stack"><h2 style="margin:0">' + clL('Badges', 'เหรียญ') + '</h2><div class="cl-badges">' + Object.keys(CL_BADGES).map(b => { const has = (clMyScore().b || []).includes(b); return '<span class="cl-bg' + (has ? ' on' : '') + '">' + ({ first: '🎯', perfect: '💯', streak3: '🔥', streak7: '⚡', live1: '🏆', pts500: '⭐', pts2000: '🌟' }[b]) + '<span class="small">' + esc(clL(CL_BADGES[b][0], CL_BADGES[b][1])) + '</span></span>'; }).join('') + '</div></section>';
}
function clViewPeople(){
  const c = CL.cls, host = clHost(), own = c.o === clMe(), pend = Object.keys(c.pend || {}), mem = Object.keys(c.m || {}).sort((a, b) => ({ owner: 0, host: 1, member: 2 }[c.m[a].r] - { owner: 0, host: 1, member: 2 }[c.m[b].r]) || String(c.m[a].n).localeCompare(String(c.m[b].n)));
  const roleTxt = r => r === 'owner' ? clL('Owner', 'เจ้าของ') : r === 'host' ? clL('Helper', 'ผู้ช่วย') : clL('Member', 'สมาชิก');
  return (host ? '<section class="card stack"><h2 style="margin:0">' + clL('Invite code', 'รหัสเชิญ') + '</h2><div class="cl-code"><b>' + esc(c.code || '') + '</b><button type="button" class="btn sm" data-act="cl-copy">' + clL('Copy invite', 'คัดลอกคำเชิญ') + '</button>' + (own ? '<button type="button" class="linkbtn small" data-act="cl-newcode">' + clL('New code', 'รหัสใหม่') + '</button>' : '') + '</div><p class="small muted" style="margin:0">' + clL('Anyone with the code can ask to join; nobody gets in until you approve them. Make a new code if it was shared too widely.', 'ทุกคนที่มีรหัสขอเข้าร่วมได้ แต่จะเข้าได้เมื่อคุณอนุมัติเท่านั้น สร้างรหัสใหม่ถ้ารหัสถูกแชร์ออกไปมากเกินไป') + '</p></section>' : '') +
    (host && pend.length ? '<section class="card stack cl-pend"><h2 style="margin:0">' + clL('Asking to join', 'ขอเข้าร่วม') + ' (' + pend.length + ')</h2><ul class="uni-mini">' + pend.map(u => '<li><span class="grow"><b>' + esc(c.pend[u].n || '') + '</b></span><button type="button" class="btn sm primary" data-act="cl-approve" data-v="' + u + '">' + clL('Let in', 'อนุญาต') + '</button><button type="button" class="btn sm" data-act="cl-decline" data-v="' + u + '">' + clL('Decline', 'ปฏิเสธ') + '</button></li>').join('') + '</ul></section>' : '') +
    '<section class="card stack"><h2 style="margin:0">' + clL('Members', 'สมาชิก') + ' (' + mem.length + ')</h2><ul class="uni-mini">' + mem.map(u => { const r = c.m[u].r;
      return '<li><span class="grow"><b>' + esc(c.m[u].n || '') + '</b>' + (u === clMe() ? ' <span class="small muted">' + clL('(you)', '(คุณ)') + '</span>' : '') + '</span><span class="pill' + (r !== 'member' ? ' good' : '') + '">' + roleTxt(r) + '</span>' +
        (own && r !== 'owner' ? '<button type="button" class="linkbtn small" data-act="cl-role" data-v="' + u + '">' + (r === 'host' ? clL('Make member', 'เปลี่ยนเป็นสมาชิก') : clL('Make helper', 'ตั้งเป็นผู้ช่วย')) + '</button>' : '') +
        ((own && r !== 'owner') || (host && r === 'member' && u !== clMe()) ? '<button type="button" class="x" data-act="cl-kick" data-v="' + u + '" aria-label="' + clL('Remove ', 'นำออก ') + esc(c.m[u].n || '') + '">×</button>' : '') + '</li>'; }).join('') + '</ul>' +
      '<p class="small muted" style="margin:0">' + clL('Helpers can add question sets, run live quizzes and let people in. Members can only see this class’s sets, leaderboard and member names.', 'ผู้ช่วยเพิ่มชุดคำถาม จัดควิซสด และอนุญาตคนเข้าได้ สมาชิกเห็นได้เพียงชุดคำถาม อันดับ และชื่อสมาชิกของห้องนี้') + '</p></section>' +
    '<section class="card stack"><div class="row" style="gap:8px;flex-wrap:wrap">' + (own ? '<button type="button" class="btn cl-danger" data-act="cl-delete">' + clL('Delete this class', 'ลบห้องเรียนนี้') + '</button>' : '<button type="button" class="btn" data-act="cl-leave">' + clL('Leave this class', 'ออกจากห้องเรียนนี้') + '</button>') + '</div></section>';
}

/* ---------- actions ---------- */
async function clAct(act, v, b){
  const F = clF(), me = clMe(), c = CL.cls;
  try {
    switch (act){
      case 'cl-open': clOpen(v); window.scrollTo({ top: 0 }); return true;
      case 'cl-back': clStop(); CL.mng = null; CL.pre = null; CL.cid = null; CL.cls = null; CL.lv = null; CL.solo = null; CL.idx = null; render(); return true;
      case 'cl-tab': CL.tab = v; CL.solo = null; CL.pre = null; CL.edit = null; CL.imp = null; CL.mng = null; render(); return true;
      case 'cl-tf': CL.tf = v; render(); return true;
      case 'cl-prac': CL.prac = !!v; render(); window.scrollTo({ top: 0 }); return true;
      case 'cl-mng': CL.mng = { sel: new Set(), ren: null, busy: '' }; render(); window.scrollTo({ top: 0 }); return true;
      case 'cl-mng-x': CL.mng = null; render(); return true;
      case 'cl-m-sel': { const S = CL.mng.sel; if (S.has(v)) S.delete(v); else S.add(v); render(); return true; }
      case 'cl-m-all': { const M = CL.mng; M.sel = M.sel.size && M.sel.size === CL.sets.length ? new Set() : new Set(CL.sets.map(x => x.id)); render(); return true; }
      case 'cl-m-ren': CL.mng.ren = v || null; render(); if (v) setTimeout(() => { const i = document.getElementById('cl-ren-t'); if (i){ i.focus(); i.select(); } }, 30); return true;
      case 'cl-m-h1': { const x = CL.sets.find(y => y.id === v); if (x) await F.updateDoc(clRef('classes', CL.cid, 'sets', v), { h: !x.h }); return true; }
      case 'cl-m-hide': { const M = CL.mng, ids = [...M.sel]; if (!ids.length) return true; M.busy = clL('Updating…', 'กำลังอัปเดต…'); render();
        try { await Promise.all(ids.map(id => F.updateDoc(clRef('classes', CL.cid, 'sets', id), { h: !!v }))); toast(v ? clL(ids.length + ' hidden from students.', 'ซ่อนจากนักเรียนแล้ว ' + ids.length + ' รายการ') : clL(ids.length + ' shown to students.', 'แสดงให้นักเรียนแล้ว ' + ids.length + ' รายการ')); }
        finally { M.busy = ''; render(); } return true; }
      case 'cl-m-del': { const M = CL.mng, ids = [...M.sel]; if (!ids.length) return true; if (!confirmInline(b, clL('Tap again to delete ' + ids.length, 'แตะอีกครั้งเพื่อลบ ' + ids.length))) return true;
        M.busy = clL('Deleting…', 'กำลังลบ…'); render();
        try { await Promise.all(ids.map(id => F.deleteDoc(clRef('classes', CL.cid, 'sets', id)))); ids.forEach(id => { if (CL.qst && CL.qst[id]) F.deleteDoc(clRef('classes', CL.cid, 'qstat', id)).catch(() => {}); }); M.sel = new Set(); if (ids.includes(CL.gid)) CL.gid = null; toast(clL(ids.length + ' deleted.', 'ลบแล้ว ' + ids.length + ' รายการ')); }
        finally { M.busy = ''; render(); } return true; }
      case 'cl-reset': { if (!confirmInline(b, clL('Tap again: your stars here go back to zero', 'แตะอีกครั้ง: ดาวของคุณในเกมนี้จะเริ่มใหม่'))) return true;
        const cur = clMyScore(), best = Object.assign({}, cur.best || {}), pre = 'g_' + v + '_'; Object.keys(best).forEach(k => { if (k.indexOf(pre) === 0) delete best[k]; });
        await F.setDoc(clRef('classes', CL.cid, 'scores', clMe()), { n: cur.n || clName(), pts: cur.pts || 0, wk: cur.wk || {}, st: cur.st || 0, last: cur.last || '', b: cur.b || [], best });
        toast(clL('Stars reset. Start again from level 1.', 'เริ่มดาวใหม่แล้ว เริ่มจากด่าน 1')); return true; }
      case 'cl-game': CL.gid = v; render(); return true;
      case 'cl-game-del': if (!confirmInline(b, clL('Tap again to remove the game for everyone', 'แตะอีกครั้งเพื่อลบเกมสำหรับทุกคน'))) return true; await F.deleteDoc(clRef('classes', CL.cid, 'sets', v)); CL.gid = null; render(); return true;
      case 'cl-snd': { const on = !clSndOn(); prefs().sfx = on ? 'all' : 'off'; prefs().sfxAsked = 1; commit(); if (on) sfx('unlock', true); return true; }
      case 'cl-lv': { const g = CL.sets.find(x => x.id === CL.gid) || CL.sets.find(x => x.k === 'game'); if (!g) return true; const i = +v, G = clGameStat(g); clSfx('tap');
        if (!G.open(i)){ toast(clL('Score 70% on level ' + i + ' to unlock this one.', 'ทำให้ได้ 70% ในด่าน ' + i + ' เพื่อปลดล็อกด่านนี้')); return true; }
        CL.pre = { gid: g.id, i }; CL.solo = null; render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-pre-x': CL.pre = null; render(); return true;
      case 'cl-lv-go': { const P = CL.pre, g = P && CL.sets.find(x => x.id === P.gid); if (!g) return true; const i = P.i, G = clGameStat(g), l = g.lv[i]; CL.pre = null;
        CL.solo = { sid: clLvKey(g.id, i), gid: g.id, lvi: i, lvn: l.n, prev: G.st[i], rf: G.st[i] >= 1, qs: clRank(clShuffle(l.qs).slice(0, 10), g.id).map(q => Object.assign(clPrep(q), { lv: i })), i: 0, mk: 0, mt: 0, pts: 0, run: 0, pick: null, miss: [], tick: new Set() }; clSfx('tap'); render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-fix': { const g = CL.sets.find(x => x.id === CL.gid); if (!g) return true; const ch = v === '\u0000' ? null : v, ks = new Set(clMissFor(g, ch)), qs = [];
        (g.lv || []).forEach((l, li) => (l.qs || []).forEach(q => { if (ks.has(clKey(q.q)) && clMissAll(g.id)[clKey(q.q)].lv === li) qs.push(Object.assign({}, q, { lv: li })); }));
        if (!qs.length){ toast(clL('Nothing to fix here.', 'ไม่มีข้อให้แก้ที่นี่')); return true; }
        CL.solo = { sid: null, fix: v, gid: g.id, lvn: clL('Fix my mistakes', 'แก้ข้อที่ผิด'), qs: clRank(clShuffle(qs).slice(0, 10), g.id).map(q => Object.assign(clPrep(q), { lv: q.lv })), i: 0, mk: 0, mt: 0, pts: 0, run: 0, pick: null, miss: [], tick: new Set() }; clSfx('tap'); render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-rc-one': { const S = CL.solo; if (!S || S.done) return true; S.tick = +v ? new Set([0]) : new Set(); return clAct('cl-rc-done', '', b); }
      case 'cl-pg': CL.pg = v; render(); return true;
      case 'cl-rep': { const S = CL.solo; if (!S) return true; S.rep = { why: null, note: '' }; render(); setTimeout(() => { const x = document.querySelector('.cl-rep'); if (x) x.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }, 40); return true; }
      case 'cl-rep-why': { const S = CL.solo; if (!S || !S.rep) return true; const t = document.getElementById('cl-rep-note'); if (t) S.rep.note = t.value; S.rep.why = v; render(); return true; }
      case 'cl-rep-x': { const S = CL.solo; if (S) S.rep = null; render(); return true; }
      case 'cl-rep-send': { const S = CL.solo, q = S && S.qs[S.i]; if (!S || !S.rep || !S.rep.why || !q) return true; const t = document.getElementById('cl-rep-note'), note = ((t && t.value) || '').trim().slice(0, 300), k = clKey(q.q);
        try { await F.setDoc(clRef('classes', CL.cid, 'reps', clCode(16).toLowerCase()), { s: S.gid || S.sid, lv: q.lv == null ? null : q.lv, k, q: String(q.q).slice(0, 380), why: S.rep.why, note, by: me, n: clName(), at: Date.now() }); (S.repd = S.repd || new Set()).add(k); S.rep = null; }
        catch(e){ toast(clErr(e)); } render(); return true; }
      case 'cl-rep-fix': { const [sid, k, lv] = String(v).split('|'); CL.fixq = { sid, k, lv: lv === '' ? null : +lv }; render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-fixq-x': CL.fixq = null; render(); return true;
      case 'cl-rep-del': { const ids = String(v).split(',').filter(Boolean); await Promise.all(ids.map(id => F.deleteDoc(clRef('classes', CL.cid, 'reps', id)).catch(() => {}))); toast(clL('Report dismissed.', 'ปิดรายงานแล้ว')); return true; }
      case 'cl-br': { const g = CL.sets.find(x => x.id === CL.gid); if (!g) return true; const L = g.lv || [], G = clGameStat(g), idx = L.map((l, i) => i).filter(i => L[i].ch === v);
        if (!clHost() && idx.some(i => G.st[i] < 1)){ toast(clL('Clear every level in this topic to open exam practice.', 'ผ่านทุกด่านในหัวข้อนี้เพื่อเปิดการฝึกแบบข้อสอบ')); return true; }
        CL.br = { gid: g.id, ch: v }; CL.solo = null; clSfx('tap'); render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-br-x': CL.br = null; render(); return true;
      case 'cl-br-go': { const k = b && b.dataset.k, u = b && b.dataset.u, t = b && b.dataset.t; if (!u) return true; try { ui.quiz.diff = null; } catch(e){}
        if (k === 'tq-start') startTopic(u, t); else if (k === 'tq-exam') startExam(u, t);
        else if (k === 'goto-papers'){ ui.papers.subj = UNIT_SUBJ[u]; ui.papers.unit = u; ui.papers.log = null; go('papers'); }
        else { ui.quiz.subj = UNIT_SUBJ[u]; ui.quiz.unit = u; ui.quiz.run = null; go('quiz'); }
        window.scrollTo({ top: 0 }); return true; }
      case 'cl-goal-ed': CL.goalEd = v ? 1 : 0; render(); if (v) setTimeout(() => { const i = document.getElementById('cl-goal-n'); if (i) i.focus(); }, 40); return true;
      case 'cl-goal-off': await F.deleteDoc(clRef('classes', CL.cid, 'sets', '_goal')); CL.goalEd = 0; toast(clL('Class goal turned off.', 'ปิดเป้าหมายของห้องแล้ว')); render(); return true;
      case 'cl-kf': CL.kf = v; render(); return true;
      case 'cl-bm': CL.bm = v; render(); return true;
      case 'cl-join-x': CL.join = null; render(); return true;
      case 'cl-forget': await clIdxSet(v, null); if ((CL.idx[v] || {}).st === 'wait') { try { await F.updateDoc(clRef('classes', v), new F.FieldPath('pend', me), F.deleteField()); } catch(e){} } CL.idx = null; render(); return true;
      case 'cl-request': { CL.busy = true; render(); await clRequest(CL.join.inv); CL.busy = false; CL.join = null; CL.idx = null; toast(clL('Request sent. You’ll get in once the owner approves.', 'ส่งคำขอแล้ว จะเข้าได้เมื่อเจ้าของห้องอนุมัติ')); render(); return true; }
      case 'cl-copy': { const t = clL('Join my class “' + c.n + '” on IAL Revise: open ', 'เข้าห้องเรียน “' + c.n + '” ของฉันใน IAL Revise: เปิด ') + MAIN_URL + '#class ' + clL('and enter the code ', 'แล้วใส่รหัส ') + c.code; (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast(clL('Invite copied.', 'คัดลอกคำเชิญแล้ว')), () => toast(c.code)); return true; }
      case 'cl-newcode': { const code = clCode(8); await F.setDoc(clRef('cinv', code), { c: CL.cid, n: c.n, o: me, on: c.on || clName() }); await F.updateDoc(clRef('classes', CL.cid), { code }); try { await F.deleteDoc(clRef('cinv', c.code)); } catch(e){} toast(clL('New code made. The old one no longer works.', 'สร้างรหัสใหม่แล้ว รหัสเดิมใช้ไม่ได้อีก')); return true; }
      case 'cl-approve': await F.updateDoc(clRef('classes', CL.cid), new F.FieldPath('m', v), { r: 'member', n: (c.pend[v] || {}).n || 'Student' }, new F.FieldPath('pend', v), F.deleteField()); return true;
      case 'cl-decline': await F.updateDoc(clRef('classes', CL.cid), new F.FieldPath('pend', v), F.deleteField()); return true;
      case 'cl-role': await F.updateDoc(clRef('classes', CL.cid), new F.FieldPath('m', v, 'r'), c.m[v].r === 'host' ? 'member' : 'host'); return true;
      case 'cl-kick': if (!confirmInline(b, clL('Remove?', 'นำออก?'))) return true; await F.updateDoc(clRef('classes', CL.cid), new F.FieldPath('m', v), F.deleteField()); try { await F.deleteDoc(clRef('classes', CL.cid, 'scores', v)); } catch(e){} return true;
      case 'cl-leave': if (!confirmInline(b, clL('Tap again to leave', 'แตะอีกครั้งเพื่อออก'))) return true; { const cid = CL.cid; try { await F.deleteDoc(clRef('classes', cid, 'scores', me)); } catch(e){} await F.updateDoc(clRef('classes', cid), new F.FieldPath('m', me), F.deleteField()); clStop(); await clIdxSet(cid, null); CL.cid = null; CL.cls = null; CL.idx = null; render(); } return true;
      case 'cl-delete': if (!confirmInline(b, clL('Tap again: deletes the class for everyone', 'แตะอีกครั้ง: ลบห้องสำหรับทุกคน'))) return true; { const cid = CL.cid; clStop();
        for (const s of CL.sets) try { await F.deleteDoc(clRef('classes', cid, 'sets', s.id)); } catch(e){}
        for (const s of CL.scores) try { await F.deleteDoc(clRef('classes', cid, 'scores', s.id)); } catch(e){}
        for (const a of CL.ans) try { await F.deleteDoc(clRef('classes', cid, 'live', 'now', 'ans', a.id)); } catch(e){}
        try { await F.deleteDoc(clRef('classes', cid, 'live', 'now')); } catch(e){}
        try { await F.deleteDoc(clRef('cinv', c.code)); } catch(e){}
        await F.deleteDoc(clRef('classes', cid)); await clIdxSet(cid, null); CL.cid = null; CL.cls = null; CL.idx = null; toast(clL('Class deleted.', 'ลบห้องเรียนแล้ว')); render(); } return true;
      case 'cl-edit': { if (!v){ CL.edit = null; render(); return true; } const s = CL.sets.find(x => x.id === v); CL.edit = s ? { id: s.id, t: s.t, txt: clUnparse(s.qs) } : { id: 'new', t: '', txt: '' }; render(); setTimeout(() => { const i = document.getElementById(s ? 'cl-sq' : 'cl-st'); if (i) i.focus(); }, 30); return true; }
      case 'cl-save-set': { const E = CL.edit, t = String(E.t || '').trim().slice(0, 80), p = clParse(E.txt); if (!t){ toast(clL('Give the set a title.', 'ตั้งชื่อชุดคำถาม')); return true; } if (!p.qs.length){ toast(clL('Add at least one complete question.', 'เพิ่มคำถามที่สมบูรณ์อย่างน้อย 1 ข้อ')); return true; } if (p.errs.length){ toast(p.errs[0]); return true; }
        const id = E.id === 'new' ? clCode(16).toLowerCase() : E.id; await F.setDoc(clRef('classes', CL.cid, 'sets', id), { t, qs: p.qs, by: clName(), at: Date.now() }, { merge: true }); CL.edit = null; toast(clL('Set saved.', 'บันทึกชุดแล้ว')); render(); return true; }
      case 'cl-del-set': if (!confirmInline(b, clL('Tap again to delete', 'แตะอีกครั้งเพื่อลบ'))) return true; await F.deleteDoc(clRef('classes', CL.cid, 'sets', v)); CL.edit = null; render(); return true;
      case 'cl-solo': { const s = CL.sets.find(x => x.id === v); if (!s || !(s.qs || []).length) return true; CL.solo = { sid: s.id, qs: clShuffle(s.qs).slice(0, 15).map(clPrep), i: 0, mk: 0, mt: 0, pts: 0, run: 0, pick: null, miss: [], tick: new Set() }; CL.tab = 'play'; render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-solo-a': { const S = CL.solo, q = S.qs[S.i]; if (!S || S.pick != null) return true; S.pick = +v; S.right = q.o[+v].k === q.c; S.mt++; if (S.right){ S.run++; S.mk++; S.last = 10 + Math.min(10, (S.run - 1) * 2); S.pts += S.last; clSfx('ok', S.run); } else { S.run = 0; S.miss.push(q.q); clSfx('no'); } if (S.gid) clMissMark(S.gid, q.lv, q, S.right); if (S.lvi != null) (S.ans = S.ans || []).push([clKey(q.q), S.right]); render(); return true; }
      case 'cl-rc-show': { const S = CL.solo, q = S.qs[S.i], t = (document.getElementById('cl-rc') || {}).value || ''; S.typed = t.trim().slice(0, 2000); S.reveal = true; S.tick = clAutoTick(S.typed, q.m); S.done = false; render(); return true; }
      case 'cl-rc-tick': { const S = CL.solo; if (S.done) return true; const j = +v; if (S.tick.has(j)) S.tick.delete(j); else S.tick.add(j); render(); return true; }
      case 'cl-rc-done': { const S = CL.solo, q = S.qs[S.i], got = S.tick.size, full = got === q.m.length; S.done = true; S.mt += q.m.length; S.mk += got;
        if (full){ S.run++; } else S.run = 0; if (!full) S.miss.push(q.q);
        S.last = got * 10 + (full ? 5 + Math.min(10, (S.run - 1) * 2) : 0); S.pts += S.last; clSfx(got ? 'ok' : 'no', full ? S.run : 1); if (S.gid) clMissMark(S.gid, q.lv, q, full); if (S.lvi != null) (S.ans = S.ans || []).push([clKey(q.q), full]); render(); return true; }
      case 'cl-solo-next': { const S = CL.solo; S.i++; S.pick = null; S.reveal = false; S.typed = ''; S.tick = new Set(); S.done = false; if (S.i >= S.qs.length){ const pct = S.mt ? Math.round(100 * S.mk / S.mt) : 0, bd = []; if (!(clMyScore().b || []).includes('first')) bd.push('first'); if (pct === 100) bd.push('perfect');
          const set = {}; if (S.lvi != null){ const best = clMyScore().best || {}, rk = clRk(S.gid, S.lvi), vk = clVk(S.gid, S.lvi), dn = clDay(), due = best[rk], v0 = best[vk] || 3;
            if (pct >= 70){ if (S.prev < 1 || due == null){ set[vk] = 3; set[rk] = dn + 3; } else if (dn >= due){ const nv = CL_GAPS[Math.min(CL_GAPS.length - 1, CL_GAPS.indexOf(v0) + 1)] || 7; set[vk] = nv; set[rk] = dn + nv; S.shine = 1; } }
            else if (S.prev >= 1){ set[vk] = 3; set[rk] = dn; }
            if (pct >= 70 && (S.prev < 1 || S.shine)){ const wk = 'w_' + clWeek(); set[wk] = (best[wk] || 0) + 1; S.goalUp = 1; }
            if (S.rf){ S.pts = Math.round(S.pts / 2); S.half = 1; } }
          try { commitQuiet(); } catch(e){}
          if (S.lvi != null && S.ans && S.ans.length){ const n = {}, r = {}; S.ans.forEach(([k, ok]) => { n[k] = F.increment(1); if (ok) r[k] = F.increment(1); }); const d = Object.keys(r).length ? { n, r } : { n }; F.setDoc(clRef('classes', CL.cid, 'qstat', S.gid), d, { merge: true }).catch(() => {}); }
          render(); try { S.res = await clAddPoints(S.pts, S.sid ? { sid: S.sid, pct, b: bd, set } : { b: bd }); } catch(e){ S.saveErr = clErr(e); } } render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-solo-x': CL.solo = null; render(); return true;
      case 'cl-imp': CL.imp = { st: 'pick' }; render(); return true;
      case 'cl-imp-x': CL.imp = null; render(); return true;
      case 'cl-imp-go': { const I = CL.imp; if (!I || !I.plan) return true; I.st = 'saving'; I.n = 0; render();
        const chosen = I.plan.filter((x, i) => I.on[i]);
        if (I.gOn){ const gid = clCode(16).toLowerCase(); await F.setDoc(clRef('classes', CL.cid, 'sets', gid), Object.assign({ t: I.gt, k: 'game', lv: I.game.lv, by: clName(), at: Date.now() }, I.u ? { u: I.u } : {})); CL.gid = gid; CL.prac = false; }
        for (const st of chosen){ const id = clCode(16).toLowerCase(); await F.setDoc(clRef('classes', CL.cid, 'sets', id), { t: st.t, g: st.g, k: st.k, qs: st.qs, by: clName(), at: Date.now() + (I.n++) }); render(); }
        CL.imp = null; toast(I.gOn ? clL('Revision game added' + (chosen.length ? ' with ' + chosen.length + ' practice sets.' : '.'), 'เพิ่มเกมทบทวนแล้ว' + (chosen.length ? ' และชุดฝึก ' + chosen.length + ' ชุด' : '')) : clL(chosen.length + ' sets added.', 'เพิ่ม ' + chosen.length + ' ชุดแล้ว')); render(); return true; }
      case 'cl-imp-g': CL.imp.gOn = !CL.imp.gOn; render(); return true;
      case 'cl-imp-t': { const I = CL.imp, i = +v; I.on[i] = !I.on[i]; render(); return true; }
      case 'cl-live-start': { const s = CL.sets.find(x => x.id === v); if (!s || !clMcq(s).length) return true; const rid = clCode(10).toLowerCase(); CL.lv = { rid, shown: Date.now() };
        await F.setDoc(clRef('classes', CL.cid, 'live', 'now'), { sid: s.id, title: s.t, rid, st: 'lobby', qi: -1, host: me, at: Date.now() }); clTick(); render(); return true; }
      case 'cl-live-join': { CL.lv = { rid: CL.live.rid, shown: Date.now() }; clTick(); render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-live-in': { CL.lv = CL.lv || { rid: CL.live.rid, shown: Date.now() }; await clMyAns({ rid: CL.live.rid, n: clName(), tot: 0, qi: -1 }); return true; }
      case 'cl-live-next': { const L = CL.live, s = { qs: clMcq(CL.sets.find(x => x.id === L.sid)) }; const n = L.st === 'lobby' ? 0 : L.qi + 1; if (CL.lv) CL.lv.auto = null;
        if (n >= (s.qs || []).length) await clLive({ st: 'end' }); else await clLive({ st: 'q', qi: n, t: Date.now() }); return true; }
      case 'cl-live-rev': if (CL.lv) CL.lv.auto = CL.live.qi; await clLive({ st: 'rev' }); return true;
      case 'cl-live-a': { const L = CL.live, s = { qs: clMcq(CL.sets.find(x => x.id === L.sid)) }, q = s.qs[L.qi], mine = CL.ans.find(a => a.id === me && a.rid === L.rid); if (!mine || mine.qi === L.qi || L.st !== 'q') return true;
        const ms = Date.now() - (CL.lv && CL.lv.shown || Date.now()), ok = +v === q.c, pts = ok ? Math.round(500 + 500 * Math.max(0, 1 - ms / (CL_LT * 1000))) : 0;
        try { sfx(ok ? 'ok' : 'tap'); } catch(e){}
        await clMyAns({ rid: L.rid, n: mine.n || clName(), qi: L.qi, a: +v, ok, pts, tot: (mine.tot || 0) + pts }); return true; }
      case 'cl-live-end': if (!confirmInline(b, clL('Tap again to end', 'แตะอีกครั้งเพื่อจบ'))) return true; await clLive({ st: 'end' }); return true;
      case 'cl-live-close': await F.deleteDoc(clRef('classes', CL.cid, 'live', 'now')); CL.lv = null; return true;
      case 'cl-live-leave': CL.lv = null; render(); return true;
    }
  } catch(e){ CL.busy = false; toast(clErr(e)); render(); return true; }
  return false;
}
/* points from a finished live quiz go to the leaderboard once */
function clLiveSave(){
  const L = CL.live; if (!L || L.st !== 'end' || !CL.lv || CL.lv.saved || CL.lv.saving) return;
  const me = clMe(), mine = CL.ans.find(a => a.id === me && a.rid === L.rid); if (!mine) return;
  CL.lv.saving = true; const top = CL.ans.filter(a => a.rid === L.rid).sort((a, b) => (b.tot || 0) - (a.tot || 0))[0];
  const pts = Math.round((mine.tot || 0) / 50), bd = top && top.id === me && (mine.tot || 0) > 0 ? ['live1'] : [];
  let k = 'cl-live-' + L.rid; try { if (localStorage.getItem(k)) { CL.lv.saved = true; return; } } catch(e){}
  clAddPoints(pts, { b: bd }).then(() => { CL.lv.saved = true; try { localStorage.setItem(k, '1'); } catch(e){} if (route() === 'class') render(); }).catch(() => { CL.lv.saving = false; });
}
async function clForm(kind, f){
  if (kind === 'cl-create'){ const n = (document.getElementById('cl-name').value || '').trim().slice(0, 40); if (!n) return true; CL.busy = true; render();
    try { const cid = await clCreate(n); CL.busy = false; clOpen(cid); CL.tab = 'people'; toast(clL('Class created. Share the code to invite people.', 'สร้างห้องเรียนแล้ว แชร์รหัสเพื่อเชิญคน')); } catch(e){ CL.busy = false; CL.err = clErr(e); render(); } return true; }
  if (kind === 'cl-goal'){ const n = Math.max(5, Math.min(2000, Math.round(+document.getElementById('cl-goal-n').value || 0))); try { await clF().setDoc(clRef('classes', CL.cid, 'sets', '_goal'), { k: 'goal', n, by: clName(), at: Date.now() }); CL.goalEd = 0; toast(clL('Class goal saved.', 'บันทึกเป้าหมายแล้ว')); } catch(e){ toast(clErr(e)); } render(); return true; }
  if (kind === 'cl-fixq'){ const X = CL.fixq, fq = X && clFindQ(X.sid, X.lv, X.k); if (!fq){ CL.fixq = null; render(); return true; }
    const val = id => ((document.getElementById(id) || {}).value || '').trim(), q0 = fq.q, mc = Array.isArray(q0.a) && q0.a.length >= 2, nq = { q: val('fq-q').slice(0, 600) };
    if (!nq.q) return true;
    if (mc){ nq.a = q0.a.map((a, j) => val('fq-a' + j).slice(0, 240)); const c = f.querySelector('input[name=fq-c]:checked'); nq.c = c ? +c.value : q0.c; if (nq.a.some(a => !a)) { toast(clL('Fill in every answer.', 'กรอกคำตอบให้ครบทุกข้อ')); return true; } }
    else { nq.m = val('fq-m').split(/\n+/).map(x => x.trim()).filter(Boolean).slice(0, 12).map(x => x.slice(0, 300)); if (!nq.m.length){ toast(clL('Add at least one mark point.', 'เพิ่มจุดให้คะแนนอย่างน้อยหนึ่งจุด')); return true; } }
    const e = val('fq-e').slice(0, 600); if (e) nq.e = e; if (q0.d) nq.d = q0.d;
    try {
      const F = clF(), S = fq.s, ref = clRef('classes', CL.cid, 'sets', S.id);
      if (S.k === 'game'){ const lv = S.lv.map((l, i) => i === fq.lv ? Object.assign({}, l, { qs: l.qs.map((q, j) => j === fq.qi ? nq : q) }) : l); await F.updateDoc(ref, { lv }); }
      else { const qs = S.qs.map((q, j) => j === fq.qi ? nq : q); await F.updateDoc(ref, { qs }); }
      const ids = (CL.reps || []).filter(r => r.s === X.sid && r.k === X.k).map(r => r.id); await Promise.all(ids.map(id => F.deleteDoc(clRef('classes', CL.cid, 'reps', id)).catch(() => {})));
      CL.fixq = null; toast(clL('Question saved. Everyone sees the fix straight away.', 'บันทึกคำถามแล้ว ทุกคนเห็นการแก้ไขทันที'));
    } catch(err){ toast(clErr(err)); }
    render(); return true; }
  if (kind === 'cl-ren'){ const id = f.dataset.v, t = (document.getElementById('cl-ren-t').value || '').trim().slice(0, 80); if (!t) return true; try { await clF().updateDoc(clRef('classes', CL.cid, 'sets', id), { t }); if (CL.mng) CL.mng.ren = null; toast(clL('Renamed.', 'เปลี่ยนชื่อแล้ว')); } catch(e){ toast(clErr(e)); } render(); return true; }
  if (kind === 'cl-join'){ const code = (document.getElementById('cl-code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); CL.join = { code };
    if (code.length !== 8){ CL.join.msg = clL('Codes have 8 letters and numbers.', 'รหัสมี 8 ตัวอักษรและตัวเลข'); render(); return true; }
    CL.busy = true; render();
    try { const inv = await clLookup(code); CL.busy = false; if (!inv) CL.join.msg = clL('No class has that code. Check it with the owner.', 'ไม่มีห้องเรียนที่ใช้รหัสนี้ ตรวจสอบกับเจ้าของห้อง'); else if ((CL.idx || {})[inv.c] && CL.idx[inv.c].st === 'in'){ CL.join = null; clOpen(inv.c); return true; } else CL.join.inv = inv; } catch(e){ CL.busy = false; CL.join.msg = clErr(e); }
    render(); return true; }
  return false;
}
function confirmInline(b, txt){ if (!b) return true; if (b.dataset.armed === '1') return true; b.dataset.armed = '1'; const o = b.innerHTML; b.textContent = txt; setTimeout(() => { if (b.isConnected){ b.dataset.armed = ''; b.innerHTML = o; } }, 3500); return false; }

/* ---------- import a spreadsheet (.xlsx or .csv) into question sets ----------
   Columns are found by their headers: Question, Answer (mark points written "1. …; 2. …") and an optional Topic.
   Written-answer sets are made per topic; short answers also become quick-fire multiple choice for live quizzes,
   with wrong options taken from other answers in the same topic. The file is read on the device: only the sets are saved. */
async function clUnzip(buf, want){
  const u8 = new Uint8Array(buf), dv = new DataView(buf), out = {};
  let e = -1; for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--){ if (dv.getUint32(i, true) === 0x06054b50){ e = i; break; } }
  if (e < 0) throw new Error('not a zip');
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  for (let k = 0; k < n; k++){
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const meth = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl)); p += 46 + nl + xl + cl;
    if (!want(name)) continue;
    const ds = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true), raw = u8.subarray(ds, ds + csz);
    if (meth === 0) out[name] = raw;
    else if (meth === 8) out[name] = new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
  }
  return out;
}
async function clReadXlsx(buf){
  const f = await clUnzip(buf, n => n === 'xl/sharedStrings.xml' || n === 'xl/workbook.xml' || n === 'xl/_rels/workbook.xml.rels' || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const X = t => new DOMParser().parseFromString(new TextDecoder().decode(t), 'application/xml');
  const ss = f['xl/sharedStrings.xml'] ? [...X(f['xl/sharedStrings.xml']).getElementsByTagName('si')].map(si => [...si.getElementsByTagName('t')].map(t => t.textContent).join('')) : [];
  let sheet = null;
  try { const wb = X(f['xl/workbook.xml']), first = wb.getElementsByTagName('sheet')[0], rid = first.getAttribute('r:id') || first.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = [...X(f['xl/_rels/workbook.xml.rels']).getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid); if (rel) sheet = 'xl/' + rel.getAttribute('Target').replace(/^\/?xl\//, '').replace(/^\//, ''); } catch(e){}
  if (!sheet || !f[sheet]) sheet = Object.keys(f).filter(n => /worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  if (!sheet) throw new Error('no sheet');
  const col = r => { let n = 0; for (const ch of r.replace(/\d+/g, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  return [...X(f[sheet]).getElementsByTagName('row')].map(row => { const a = []; [...row.getElementsByTagName('c')].forEach(c => { const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], r = c.getAttribute('r');
      const val = t === 's' ? ss[+(v && v.textContent)] : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v ? v.textContent : ''; a[r ? col(r) : a.length] = val == null ? '' : String(val); }); return a; });
}
function clReadCsv(txt){
  const rows = [], d = txt.indexOf('\t') > -1 && txt.indexOf(',') === -1 ? '\t' : ','; let row = [], cur = '', q = false;
  for (let i = 0; i < txt.length; i++){ const ch = txt[i];
    if (q){ if (ch === '"' && txt[i + 1] === '"'){ cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; }
    else if (ch === '"') q = true; else if (ch === d){ row.push(cur); cur = ''; } else if (ch === '\n' || ch === '\r'){ if (ch === '\r' && txt[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; } else cur += ch; }
  if (cur || row.length){ row.push(cur); rows.push(row); }
  return rows;
}
function clRows(rows){
  rows = rows.filter(r => r && r.some(c => String(c || '').trim()));
  if (!rows.length) return [];
  const h = rows[0].map(c => String(c || '').toLowerCase().trim());
  let qi = h.findIndex(c => /question|prompt/.test(c)), ai = h.findIndex(c => /answer|mark|solution/.test(c)), ti = h.findIndex(c => /topic|chapter|section|unit/.test(c)), di = h.findIndex(c => /difficult/.test(c));
  let body = rows.slice(1);
  if (qi < 0 || ai < 0){ body = rows; const numFirst = rows.slice(0, 5).every(r => /^\d+$/.test(String(r[0] || '').trim())); qi = numFirst ? 1 : 0; ai = qi + 1; ti = (rows[0].length > ai + 1) ? ai + 1 : -1; }
  return body.map(r => ({ q: String(r[qi] || '').trim(), a: String(r[ai] || '').trim(), t: ti >= 0 ? String(r[ti] || '').trim() : '', d: di >= 0 ? clDiffParse(r[di]) : 0 })).filter(x => x.q && x.a);
}
function clTopic(t){
  let s = String(t || '').replace(/\s+/g, ' ').trim(); const laq = /^LAQ\b\s*:?\s*/i.test(s); s = s.replace(/^LAQ\b\s*:?\s*/i, '');
  let m = /^(\d+(?:\.\d+)?)\.?(?:\s*[\/\-–]\s*\d+(?:\.\d+)?)*\s*:?\s*(.*)$/.exec(s), code = '';
  if (!m){ const c = /^([A-Za-z]{1,4})\s?(\d{1,3})\b\s*:?\s*(.*)$/.exec(s); if (c){ code = c[1].toUpperCase() + c[2]; m = [s, '', c[3]]; } }
  const num = m ? m[1] : '', name = ((m ? m[2] : s) || s || 'Questions').replace(/^the\s+/i, '');
  const nm = name.replace(/\b\w/, c => c.toUpperCase());
  return { laq, num, code, name: code ? code + ' ' + nm : nm, key: (num || code) + '|' + nm.toLowerCase().replace(/\bthe\b/g, '').replace(/\s+/g, ' ').trim(), ch: num ? num.split('.')[0] : '' };
}
function clClean(t){ return String(t || '').replace(/\r/g, '').replace(/[ \t\u00a0]+/g, ' ').trim(); }
function clPoints(a){
  const t = clClean(a);
  const parts = t.replace(/(^|[;,\n]|\.\s)\s*\d{1,2}[.)]\s+/g, '$1\u0001').split('\u0001').map(x => x.trim().replace(/[;,]$/, '').trim()).filter(Boolean);
  return (parts.length ? parts : [t]).slice(0, 12).map(x => x.slice(0, 300));
}
function clChunks(a, size){ const k = Math.ceil(a.length / size), per = Math.ceil(a.length / k), out = []; for (let i = 0; i < a.length; i += per) out.push(a.slice(i, i + per)); return out; }
function clNumCmp(a, b){ const pa = (a || '99').split('.').map(Number), pb = (b || '99').split('.').map(Number); return (pa[0] - pb[0]) || ((pa[1] || 0) - (pb[1] || 0)); }
function clPlan(items){
  const topics = new Map();
  items.forEach(it => { const T = clTopic(it.t); const k = (T.laq ? 'L' : 'S') + T.key; if (!topics.has(k)) topics.set(k, { ...T, items: [] }); topics.get(k).items.push(Object.assign({ q: clClean(it.q).slice(0, 600), m: clPoints(it.a) }, it.d ? { d: it.d } : {})); });
  const all = [...topics.values()].sort((a, b) => clNumCmp(a.num, b.num) || a.name.localeCompare(b.name, undefined, { numeric: true }));
  const sets = [], chName = c => c ? clL('Topic ', 'หัวข้อ ') + c : clL('Other', 'อื่น ๆ');
  // written-answer sets: one topic each, small neighbouring topics joined, at most 30 questions
  let cur = null; const flush = () => { if (cur && cur.qs.length){ sets.push({ t: cur.names.join(' · ').slice(0, 78), g: chName(cur.ch), k: 'rc', qs: cur.qs.map(x => Object.assign({ q: x.q, m: x.m }, x.d ? { d: x.d } : {})) }); } cur = null; };
  all.filter(T => !T.laq).forEach(T => { if (cur && (cur.ch !== T.ch || cur.qs.length + T.items.length > 30 || cur.qs.length >= 8)) flush(); if (!cur) cur = { ch: T.ch, names: [], qs: [] }; cur.names.push((T.num ? T.num + ' ' : '') + T.name); T.items.forEach(x => { if (cur.qs.length >= 30){ flush(); cur = { ch: T.ch, names: [(T.num ? T.num + ' ' : '') + T.name + ' (cont.)'], qs: [] }; } cur.qs.push(x); }); });
  flush();
  // long-answer questions: one set per chapter
  const lq = all.filter(T => T.laq); [...new Set(lq.map(T => T.ch))].forEach(c => { const ch = clChunks(lq.filter(T => T.ch === c).flatMap(T => T.items), 30); ch.forEach((qs, i) => sets.push({ t: clL('Long answers · ', 'คำถามยาว · ') + chName(c) + (ch.length > 1 ? ' (' + (i + 1) + ')' : ''), g: chName(c), k: 'laq', qs })); });
  // quick-fire multiple choice from short answers
  const short = all.filter(T => !T.laq).flatMap(T => T.items.filter(x => x.m.length <= 2 && x.m.join('; ').length <= 120).map(x => ({ ...x, src: x, ans: x.m.join('; '), tk: T.key, ch: T.ch })));
  const sim = (a, b) => { const A = new Set(clWords(a)), B = clWords(b); if (!A.size || !B.length) return 0; return B.filter(w => A.has(w)).length / Math.max(A.size, B.length); };
  [...new Set(short.map(x => x.ch))].forEach(c => {
    const pool = short.filter(x => x.ch === c), qs = [], used = new Map();
    pool.forEach(x => {
      const ok = y => y !== x && y.ans.toLowerCase() !== x.ans.toLowerCase() && sim(x.ans, y.ans) < 0.5 && y.ans.length >= x.ans.length * 0.4 && y.ans.length <= x.ans.length * 2.5 + 20;
      const byN = l => l.sort((p, q) => (Math.abs(p.m.length - x.m.length) - Math.abs(q.m.length - x.m.length)) || ((used.get(p.ans) || 0) - (used.get(q.ans) || 0)));
      const near = byN(clShuffle(pool.filter(y => y.tk === x.tk && ok(y)))), far = byN(clShuffle(pool.filter(y => y.tk !== x.tk && ok(y))));
      const ds = []; for (const y of near.concat(far)){ if (ds.length >= 3) break; if (!ds.some(d => d.toLowerCase() === y.ans.toLowerCase() || sim(d, y.ans) >= 0.5)) ds.push(y.ans); }
      if (ds.length < 3) return; ds.forEach(d => used.set(d, (used.get(d) || 0) + 1));
      const c0 = Math.floor(Math.random() * 4), a = ds.slice(); a.splice(c0, 0, x.ans);
      const mq = Object.assign({ q: x.q, a: a.map(s => s.slice(0, 240)), c: c0, e: '' }, x.d ? { d: x.d } : {}); qs.push(mq); x.src.mcq = mq;
    });
    const ch = clChunks(qs, 25); ch.forEach((part, i) => sets.push({ t: clL('Quick-fire · ', 'ปรนัย · ') + chName(c) + (ch.length > 1 ? ' (' + (i + 1) + ')' : ''), g: chName(c), k: 'qf', qs: part }));
  });
  // the revision game: one level per topic (long answers join their topic), small topics merged with a neighbour
  const lv = [];
  all.filter(T => !T.laq).forEach(T => lv.push({ key: T.key, n: (T.num ? T.num + ' ' : '') + T.name, ch: T.ch, items: T.items.slice() }));
  all.filter(T => T.laq).forEach(T => { const nm = T.key.split('|')[1]; const home = lv.find(L => L.key === T.key) || lv.find(L => L.key.split('|')[1] === nm) || lv.find(L => L.key.split('|')[0] === T.num && T.num); if (home) home.items.push(...T.items); else lv.push({ key: T.key, n: (T.num ? T.num + ' ' : '') + T.name, ch: T.ch, items: T.items.slice() }); });
  lv.sort((a, b) => { const x = a.key.split('|')[0], y = b.key.split('|')[0]; return /^\d/.test(x) && /^\d/.test(y) ? clNumCmp(x, y) : x.localeCompare(y, undefined, { numeric: true }); });
  for (let i = 0; i < lv.length; i++){ const L = lv[i]; if (L.items.length >= 4) continue; const nb = (lv[i - 1] && lv[i - 1].ch === L.ch) ? lv[i - 1] : (lv[i + 1] && lv[i + 1].ch === L.ch) ? lv[i + 1] : null; if (!nb) continue;
    nb.items.push(...L.items); const a = nb.n.split(' '), b = L.n.split(' '); nb.n = a[0] === b[0] ? nb.n + ' & ' + b.slice(1).join(' ') : nb === lv[i - 1] ? nb.n + ' · ' + L.n : L.n + ' · ' + nb.n; lv.splice(i, 1); i--; }
  for (let i = 0; i < lv.length; i++){ const L = lv[i]; if (L.items.length <= 20) continue; const k = Math.ceil(L.items.length / 15), parts = Array.from({ length: k }, () => []);
    L.items.forEach((x, j) => parts[j % k].push(x)); lv.splice(i, 1, ...parts.map((items, j) => ({ ...L, n: L.n + ' (' + (j + 1) + '/' + k + ')', items }))); i += k - 1; }
  const game = { k: 'game', lv: lv.map(L => ({ n: L.n.slice(0, 70), ch: L.ch, qs: L.items.map(x => Object.assign(x.mcq ? { q: x.mcq.q, a: x.mcq.a, c: x.mcq.c } : { q: x.q, m: x.m }, x.d ? { d: x.d } : {})) })) };
  return { sets, game, nq: items.length, nt: all.length };
}
function clViewImport(){
  const I = CL.imp;
  if (I.st === 'saving') return '<section class="card stack"><h2 style="margin:0">' + clL('Adding sets…', 'กำลังเพิ่มชุด…') + '</h2><p class="muted" style="margin:0">' + I.n + ' / ' + I.plan.filter((x, i) => I.on[i]).length + '</p></section>';
  if (I.st === 'plan'){
    const on = I.on.filter(Boolean).length + (I.gOn ? 1 : 0);
    return '<section class="card stack"><div class="card-h"><h2>' + clL('Ready to add', 'พร้อมเพิ่ม') + '</h2><span class="small muted">' + esc(I.file) + '</span></div>' +
      '<p style="margin:0">' + clL(I.nq + ' questions in ' + I.nt + ' topics.', I.nq + ' คำถามใน ' + I.nt + ' หัวข้อ') + '</p>' +
      '<button type="button" class="cl-mkb cl-gopt' + (I.gOn ? ' on' : '') + '" data-act="cl-imp-g" aria-pressed="' + I.gOn + '"><span class="cl-box" aria-hidden="true">' + (I.gOn ? '✓' : '') + '</span><span class="grow"><b>' + clL('Revision game: ', 'เกมทบทวน: ') + esc(I.gt) + '</b><span class="small muted"> · ' + I.game.lv.length + ' ' + clL('levels with stars and unlocks', 'ด่าน มีดาวและปลดล็อก') + '</span></span></button>' +
      (I.gOn ? clUnitSelect('cl-imp-u', '', I.u || '') + '<p class="small muted" style="margin:-4px 0 0">' + (I.u ? clL('Guessed from the file name. Cleared topics will link to exam-style practice for this unit.', 'เดาจากชื่อไฟล์ หัวข้อที่ผ่านแล้วจะลิงก์ไปยังการฝึกแบบข้อสอบของยูนิตนี้') : clL('Pick the unit so cleared topics can link to exam-style practice. You can change it later in Manage.', 'เลือกยูนิตเพื่อให้หัวข้อที่ผ่านลิงก์ไปยังการฝึกแบบข้อสอบ เปลี่ยนภายหลังได้ในหน้าจัดการ')) + '</p>' : '') + '<h3 style="margin:6px 0 0">' + clL('Practice sets (optional)', 'ชุดฝึก (ไม่บังคับ)') + '</h3><p class="small muted" style="margin:0">' + clL('Quick-fire sets are ticked so you can run live quizzes; the game already covers the written answers.', 'เลือกชุดปรนัยไว้เพื่อใช้ควิซสด เกมครอบคลุมคำถามเขียนตอบแล้ว') + '</p>' +
      '<ul class="cl-impl">' + I.plan.map((st, i) => '<li><button type="button" class="cl-mkb' + (I.on[i] ? ' on' : '') + '" data-act="cl-imp-t" data-v="' + i + '" aria-pressed="' + !!I.on[i] + '"><span class="cl-box" aria-hidden="true">' + (I.on[i] ? '✓' : '') + '</span><span class="grow"><b>' + esc(st.t) + '</b><span class="small muted"> · ' + st.qs.length + ' ' + (st.k === 'qf' ? clL('quick-fire', 'ปรนัย') : st.k === 'laq' ? clL('long answers', 'คำถามยาว') : clL('written answers', 'เขียนตอบ')) + '</span></span></button></li>').join('') + '</ul>' +
      '<p class="small muted" style="margin:0">' + clL('Quick-fire wrong options are other answers from the same topic. Check a couple before a live quiz; you can edit any set afterwards.', 'ตัวเลือกผิดของปรนัยมาจากคำตอบอื่นในหัวข้อเดียวกัน ตรวจสักสองสามข้อก่อนเล่นควิซสด แก้ไขชุดได้ภายหลัง') + '</p>' +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-act="cl-imp-go"' + (on ? '' : ' disabled') + '>' + clL('Add ' + on + ' sets to this class', 'เพิ่ม ' + on + ' ชุดในห้องนี้') + '</button><button type="button" class="btn" data-act="cl-imp-x">' + clL('Cancel', 'ยกเลิก') + '</button></div></section>';
  }
  return '<section class="card stack"><div class="card-h"><h2>' + clL('Import from a spreadsheet', 'นำเข้าจากสเปรดชีต') + '</h2></div>' +
    '<p style="margin:0">' + clL('Choose an Excel (.xlsx) or CSV file with a Question column, an Answer column and, if you like, a Topic column. Write answers as mark points: “1. …; 2. …”.', 'เลือกไฟล์ Excel (.xlsx) หรือ CSV ที่มีคอลัมน์คำถาม คำตอบ และหัวข้อ (ถ้ามี) เขียนคำตอบเป็นจุดให้คะแนน: “1. …; 2. …”') + '</p>' +
    '<p class="small" style="margin:0">' + clL('New to this? Start from the template: it has the right columns, examples of mark points, formulas and long-answer questions, and a sheet of tips.', 'เพิ่งเริ่มใช่ไหม เริ่มจากแม่แบบ: มีคอลัมน์ที่ถูกต้อง ตัวอย่างจุดให้คะแนน สูตร คำถามยาว และแผ่นคำแนะนำ') + ' <a href="templates/ial-revise-question-template.xlsx" download>' + clL('Template (.xlsx)', 'แม่แบบ (.xlsx)') + '</a> · <a href="templates/ial-revise-question-template.csv" download>' + clL('Template (.csv)', 'แม่แบบ (.csv)') + '</a></p>' +
    '<label class="btn primary cl-file"><input type="file" id="cl-file" accept=".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" hidden>' + clL('Choose file', 'เลือกไฟล์') + '</label>' +
    (I.err ? '<p class="small cl-errl" style="margin:0">' + esc(I.err) + '</p>' : '') +
    '<p class="small muted" style="margin:0">' + clL('The file is read on this device and isn’t uploaded; only the question sets are saved, and only this class’s members can see them.', 'ไฟล์ถูกอ่านบนอุปกรณ์นี้และไม่ได้อัปโหลด บันทึกเฉพาะชุดคำถาม และเฉพาะสมาชิกห้องนี้เท่านั้นที่เห็น') + '</p>' +
    '<button type="button" class="linkbtn small" data-act="cl-imp-x" style="align-self:flex-start">' + clL('Cancel', 'ยกเลิก') + '</button></section>';
}
document.addEventListener('change', async e => {
  const el = e.target; if (!el) return;
  if (el.classList && el.classList.contains('cl-imp-u')){ if (CL.imp) CL.imp.u = el.value; return; }
  if (el.classList && el.classList.contains('cl-gu')){ try { await clF().updateDoc(clRef('classes', CL.cid, 'sets', el.dataset.v), { u: el.value || clF().deleteField() }); toast(el.value ? clL('Unit saved: ', 'บันทึกยูนิต: ') + clUnitName(el.value) : clL('Unit cleared.', 'ล้างยูนิตแล้ว')); } catch(err){ toast(clErr(err)); } return; }
  if (el.id !== 'cl-file' || !el.files || !el.files[0] || !CL.imp) return;
  const file = el.files[0]; CL.imp.err = '';
  try {
    if (file.size > 8e6) throw new Error(clL('That file is over 8 MB.', 'ไฟล์ใหญ่เกิน 8 MB'));
    const rows = /\.xlsx$/i.test(file.name) ? await clReadXlsx(await file.arrayBuffer()) : clReadCsv(await file.text());
    const items = clRows(rows);
    if (!items.length) throw new Error(clL('No questions found. The sheet needs Question and Answer columns.', 'ไม่พบคำถาม ชีตต้องมีคอลัมน์คำถามและคำตอบ'));
    const P = clPlan(items);
    const gt = file.name.replace(/^[0-9a-f]{6,}[-_]/i, '').replace(/\.(xlsx|csv|tsv|txt)$/i, '').replace(/[_]+/g, ' ').replace(/\s*v\.?\s*\d+(\.\d+)*\s*$/i, '').trim().slice(0, 60) || clL('Revision game', 'เกมทบทวน');
    CL.imp = { st: 'plan', file: file.name, gt, u: clGuessUnit(file.name + ' ' + gt), game: P.game, gOn: true, plan: P.sets, on: P.sets.map(st => st.k === 'qf'), nq: P.nq, nt: P.nt };
  } catch(err){ CL.imp.err = err && err.message && !/zip|sheet/.test(err.message) ? err.message : clL('Couldn’t read that file. Save it as .xlsx or .csv and try again.', 'อ่านไฟล์ไม่ได้ บันทึกเป็น .xlsx หรือ .csv แล้วลองใหม่'); }
  render();
});
