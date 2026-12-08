/* IAL Revise · Classroom
   Invite-only classes: the owner shares a code, people ask to join, the owner (or a helper) approves them.
   Members play the class's question sets on their own (points, daily streak, weekly leaderboard, badges)
   or together in a live quiz the host runs. Everything lives in Firestore under classes/{id}; the security
   rules (firestore-classes.rules) let only members read it and only the owner and helpers change content.
   Loaded on demand when the Class tab opens. */
const CL = { idx: null, list: [], cid: null, cls: null, sets: [], scores: [], live: null, ans: [], un: [], tab: 'play', err: '', busy: false, join: null, solo: null, edit: null, lv: null };
const CL_TABS = [['play', 'Play', 'เล่น'], ['board', 'Leaderboard', 'อันดับ'], ['people', 'People', 'สมาชิก']];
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
  clStop(); CL.cid = cid; CL.cls = null; CL.sets = []; CL.scores = []; CL.live = null; CL.ans = []; CL.tab = 'play'; CL.solo = null; CL.edit = null; CL.err = '';
  const F = clF(), fs = FB.fs, rr = () => { if (route() === 'class') render(); };
  CL.un.push(F.onSnapshot(clRef('classes', cid), s => { CL.cls = s.exists() ? s.data() : null; if (CL.cls && !CL.cls.m[clMe()]) { CL.cls = null; CL.err = clL('You’re no longer in this class.', 'คุณไม่ได้อยู่ในห้องเรียนนี้แล้ว'); } rr(); }, e => { CL.err = clErr(e); rr(); }));
  CL.un.push(F.onSnapshot(F.collection(fs, 'classes', cid, 'sets'), s => { CL.sets = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.at || 0) - (a.at || 0)); rr(); }, () => {}));
  CL.un.push(F.onSnapshot(F.collection(fs, 'classes', cid, 'scores'), s => { CL.scores = s.docs.map(d => ({ id: d.id, ...d.data() })); rr(); }, () => {}));
  CL.un.push(F.onSnapshot(clRef('classes', cid, 'live', 'now'), s => { const was = CL.live && CL.live.qi; CL.live = s.exists() ? s.data() : null; if (CL.live && CL.lv && (CL.lv.rid !== CL.live.rid || CL.live.qi !== was)) { if (CL.lv.rid !== CL.live.rid) CL.lv = null; else { CL.lv.pick = null; CL.lv.shown = Date.now(); } } rr(); }, () => {}));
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
  const best = Object.assign({}, cur.best || {}); if (extra && extra.sid != null) best[extra.sid] = Math.max(best[extra.sid] || 0, extra.pct || 0);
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
  const push = () => { if (!q) return; if (q.a.length < 2) errs.push(clL('“' + q.q.slice(0, 40) + '” needs at least two answers.', '“' + q.q.slice(0, 40) + '” ต้องมีคำตอบอย่างน้อย 2 ข้อ')); else if (q.c < 0) errs.push(clL('“' + q.q.slice(0, 40) + '” needs one answer marked with *.', '“' + q.q.slice(0, 40) + '” ต้องมีคำตอบที่ถูก 1 ข้อ ทำเครื่องหมาย *')); else if (q.a.length > 4) errs.push(clL('“' + q.q.slice(0, 40) + '” has more than four answers.', '“' + q.q.slice(0, 40) + '” มีคำตอบเกิน 4 ข้อ')); else out.push(q); q = null; };
  String(txt || '').replace(/\r/g, '').split('\n').forEach(raw => {
    const l = raw.trim(); if (!l){ return; }
    let m;
    if ((m = /^q\s*[:.)]\s*(.+)$/i.exec(l)) || (m = /^\d+\s*[.)]\s*(.+)$/.exec(l))){ push(); q = { q: m[1].slice(0, 600), a: [], c: -1, e: '' }; }
    else if (q && (m = /^\*\s*(.+)$/.exec(l))){ if (q.c >= 0) errs.push(clL('“' + q.q.slice(0, 40) + '” has more than one answer marked *.', '“' + q.q.slice(0, 40) + '” มีคำตอบที่ทำเครื่องหมาย * มากกว่า 1 ข้อ')); q.c = q.a.length; q.a.push(m[1].slice(0, 240)); }
    else if (q && (m = /^[-–•]\s*(.+)$/.exec(l))) q.a.push(m[1].slice(0, 240));
    else if (q && (m = /^e\s*[:.)]\s*(.+)$/i.exec(l))) q.e = m[1].slice(0, 600);
    else if (q && !q.a.length) q.q += ' ' + l.slice(0, 300);
    else if (q && q.e) q.e += ' ' + l.slice(0, 300);
  });
  push();
  return { qs: out.slice(0, 60), errs };
}
function clUnparse(qs){ return (qs || []).map(q => 'Q: ' + q.q + '\n' + q.a.map((a, i) => (i === q.c ? '* ' : '- ') + a).join('\n') + (q.e ? '\nE: ' + q.e : '')).join('\n\n'); }
function clShuffle(a){ a = a.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

/* ---------- views ---------- */
function viewClass(){
  const H = (t, sub) => '<div><h1>' + t + '</h1>' + (sub ? '<p class="muted" style="margin:4px 0 0">' + sub + '</p>' : '') + '</div>';
  if (!(typeof ACCT !== 'undefined' && ACCT)) return '<div class="stack">' + H(clL('Classroom', 'ห้องเรียน')) + '<div class="card stack"><p style="margin:0">' + clL('Classrooms work on the main IAL Revise site, where you sign in.', 'ห้องเรียนใช้งานได้บนเว็บไซต์หลักของ IAL Revise ที่มีการลงชื่อเข้าใช้') + '</p><div class="row"><a class="btn primary" href="https://ungkoon145.github.io/ial-study-hub/#class" target="_blank" rel="noopener">' + clL('Open the main site', 'เปิดเว็บไซต์หลัก') + '</a></div></div></div>';
  if (!FB.user) return '<div class="stack">' + H(clL('Classroom', 'ห้องเรียน'), clL('Private classes for your study group or a teacher’s class: play quizzes together, keep a streak, top the weekly leaderboard.', 'ห้องเรียนส่วนตัวสำหรับกลุ่มติวหรือชั้นเรียนของครู เล่นควิซด้วยกัน รักษาสถิติต่อเนื่อง และขึ้นอันดับประจำสัปดาห์')) +
    '<div class="card stack"><p style="margin:0">' + clL('Classrooms need an account so the owner can let you in.', 'ห้องเรียนต้องใช้บัญชีเพื่อให้เจ้าของห้องอนุญาตให้คุณเข้า') + '</p><div class="row" style="gap:8px;flex-wrap:wrap">' + (typeof gButton === 'function' ? gButton(clL('Sign in with Google', 'ลงชื่อเข้าใช้ด้วย Google')) : '') + '<button class="btn ghost" data-act="fb-gate">' + clL('Other ways to sign in', 'วิธีอื่นในการลงชื่อเข้าใช้') + '</button></div></div></div>';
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
  if (CL.live && CL.live.st !== 'off' && (CL.lv || clHost())) return clViewLive();
  const host = clHost(), pend = Object.keys(c.pend || {}), mem = Object.keys(c.m || {}).length, me = clMyScore();
  const liveBan = CL.live && CL.live.st && CL.live.st !== 'off' && CL.live.st !== 'end' ? '<button type="button" class="cl-liveban" data-act="cl-live-join"><span class="cl-dot"></span><span class="grow"><b>' + clL('Live quiz now', 'ควิซสดกำลังเล่น') + '</b><span class="small">' + esc(CL.live.title || '') + '</span></span><span class="btn sm primary">' + clL('Join', 'เข้าร่วม') + '</span></button>' : '';
  const body = CL.tab === 'board' ? clViewBoard() : CL.tab === 'people' ? clViewPeople() : clViewPlay();
  return '<div class="stack cl-v"><button type="button" class="linkbtn small" data-act="cl-back" style="align-self:flex-start">‹ ' + clL('All classes', 'ห้องเรียนทั้งหมด') + '</button>' +
    '<header class="cl-head"><div class="grow"><h1>' + esc(c.n) + '</h1><p class="small muted" style="margin:2px 0 0">' + mem + ' ' + clL(mem === 1 ? 'member' : 'members', 'สมาชิก') + ' · ' + clL('owner ', 'เจ้าของ ') + esc(c.on || '') + '</p></div>' +
      '<div class="cl-me"><div><b>' + (me.pts || 0).toLocaleString() + '</b><span>' + clL('points', 'คะแนน') + '</span></div><div><b>' + (me.last === todayStr() || me.last === clYest() ? me.st || 0 : 0) + '🔥</b><span>' + clL('day streak', 'วันต่อเนื่อง') + '</span></div></div></header>' +
    liveBan + '<nav class="uni-tabs" aria-label="' + clL('Class sections', 'ส่วนของห้องเรียน') + '">' + CL_TABS.map(t => '<a href="#class" data-act="cl-tab" data-v="' + t[0] + '"' + (CL.tab === t[0] ? ' aria-current="page"' : '') + '>' + esc(clL(t[1], t[2])) + (t[0] === 'people' && host && pend.length ? ' <span class="cl-badge">' + pend.length + '</span>' : '') + '</a>').join('') + '</nav>' + body + '</div>';
}
function clYest(){ const d = new Date(todayStr() + 'T12:00:00'); d.setDate(d.getDate() - 1); return d.toISOString().slice(0, 10); }
function clViewPlay(){
  const host = clHost(), me = clMyScore();
  if (CL.edit) return clViewEdit();
  const sets = CL.sets.length ? '<ul class="cl-sets">' + CL.sets.map((s, i) => { const b = (me.best || {})[s.id];
      return '<li class="card cl-set" style="--c:' + CL_COL[i % 4] + '"><div class="grow"><h3>' + esc(s.t) + '</h3><p class="small muted" style="margin:2px 0 0">' + (s.qs || []).length + ' ' + clL('questions', 'ข้อ') + (b != null ? ' · ' + clL('your best ', 'ดีที่สุด ') + b + '%' : '') + (s.by ? ' · ' + clL('by ', 'โดย ') + esc(s.by) : '') + '</p></div>' +
        '<div class="cl-setb"><button type="button" class="btn primary" data-act="cl-solo" data-v="' + s.id + '">' + clL('Practise', 'ฝึก') + '</button>' + (host ? '<button type="button" class="btn" data-act="cl-live-start" data-v="' + s.id + '">' + clL('Start live quiz', 'เริ่มควิซสด') + '</button><button type="button" class="linkbtn small" data-act="cl-edit" data-v="' + s.id + '">' + clL('Edit', 'แก้ไข') + '</button>' : '') + '</div></li>'; }).join('') + '</ul>'
    : '<section class="card"><p class="muted" style="margin:0">' + (host ? clL('No question sets yet. Add the first one.', 'ยังไม่มีชุดคำถาม เพิ่มชุดแรกได้เลย') : clL('No question sets yet. The owner will add some soon.', 'ยังไม่มีชุดคำถาม เจ้าของห้องจะเพิ่มเร็ว ๆ นี้')) + '</p></section>';
  return '<section class="cl-how small muted">' + clL('Practise any time: 10 points for each right answer, plus a bonus for answers in a row. Play on different days to build your streak.', 'ฝึกได้ทุกเวลา: ตอบถูกได้ 10 คะแนน และได้โบนัสเมื่อตอบถูกติดกัน เล่นต่างวันเพื่อสร้างสถิติต่อเนื่อง') + '</section>' + sets +
    (host ? '<button type="button" class="btn" data-act="cl-edit" data-v="new" style="align-self:flex-start">+ ' + clL('Add a question set', 'เพิ่มชุดคำถาม') + '</button>' : '');
}
function clViewEdit(){
  const E = CL.edit, p = clParse(E.txt);
  return '<section class="card stack cl-edit"><div class="card-h"><h2>' + (E.id === 'new' ? clL('New question set', 'ชุดคำถามใหม่') : clL('Edit question set', 'แก้ไขชุดคำถาม')) + '</h2></div>' +
    '<label class="f">' + clL('Title', 'ชื่อชุด') + '<input id="cl-st" maxlength="80" value="' + esc(E.t || '') + '" placeholder="' + clL('e.g. Integration by parts', 'เช่น Integration by parts') + '"></label>' +
    '<label class="f">' + clL('Questions', 'คำถาม') + '<textarea id="cl-sq" rows="14" spellcheck="false" placeholder="Q: What is $\\frac{d}{dx}\\sin x$?\n* $\\cos x$\n- $-\\cos x$\n- $\\sin x$\nE: The derivative of sine is cosine.">' + esc(E.txt || '') + '</textarea></label>' +
    '<p class="small muted" style="margin:0">' + clL('Start each question with Q:, put each answer on its own line starting with - , mark the right one with * instead, and add E: for an optional explanation. Use $…$ for maths. Up to 4 answers and 60 questions.', 'ขึ้นต้นคำถามด้วย Q: คำตอบแต่ละข้อขึ้นบรรทัดใหม่ด้วย - และใช้ * แทนสำหรับข้อที่ถูก เพิ่ม E: สำหรับคำอธิบาย ใช้ $…$ สำหรับคณิตศาสตร์ สูงสุด 4 คำตอบ และ 60 ข้อ') + '</p>' +
    '<p class="small" style="margin:0" data-cl-sum>' + clEditSum(p) + '</p>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-act="cl-save-set">' + clL('Save set', 'บันทึกชุด') + '</button><button type="button" class="btn" data-act="cl-edit" data-v="">' + clL('Cancel', 'ยกเลิก') + '</button>' + (E.id !== 'new' ? '<button type="button" class="linkbtn small cl-danger" data-act="cl-del-set" data-v="' + E.id + '">' + clL('Delete set', 'ลบชุด') + '</button>' : '') + '</div></section>';
}
function clEditSum(p){ return '<b>' + p.qs.length + '</b> ' + clL('questions ready', 'ข้อพร้อมใช้') + (p.errs.length ? ' · <span class="cl-errl">' + esc(p.errs.slice(0, 3).join(' ')) + '</span>' : ''); }
document.addEventListener('input', e => { if (e.target && e.target.id === 'cl-sq' && CL.edit){ CL.edit.txt = e.target.value; const s = document.querySelector('[data-cl-sum]'); if (s) s.innerHTML = clEditSum(clParse(e.target.value)); } if (e.target && e.target.id === 'cl-st' && CL.edit) CL.edit.t = e.target.value; });

/* ---------- solo practice ---------- */
function clViewSolo(){
  const S = CL.solo, q = S.qs[S.i];
  if (!q){
    const pct = Math.round(100 * S.ok / S.qs.length);
    return '<div class="stack cl-v"><section class="card stack cl-done">' + (S.party ? '' : (S.party = 1, typeof confetti === 'function' && pct >= 70 ? confetti('var(--primary)') : '')) + '<h1 style="margin:0">' + (pct === 100 ? clL('Perfect!', 'เต็ม!') : pct >= 70 ? clL('Great work', 'เยี่ยมมาก') : clL('Set finished', 'จบชุดแล้ว')) + '</h1>' +
      '<div class="cl-big"><div><b>' + S.ok + '/' + S.qs.length + '</b><span>' + clL('correct', 'ถูก') + '</span></div><div><b>+' + S.pts + '</b><span>' + clL('points', 'คะแนน') + '</span></div><div><b>' + (S.res ? S.res.st : '…') + '🔥</b><span>' + clL('day streak', 'วันต่อเนื่อง') + '</span></div></div>' +
      (S.res && S.res.nb.length ? '<p style="margin:0">' + clL('New badge: ', 'เหรียญใหม่: ') + S.res.nb.map(b => '<span class="pill good">' + esc(clL(CL_BADGES[b][0], CL_BADGES[b][1])) + '</span>').join(' ') + '</p>' : '') +
      (S.saveErr ? '<p class="small cl-errl" style="margin:0">' + esc(S.saveErr) + '</p>' : '') +
      '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-act="cl-solo" data-v="' + S.sid + '">' + clL('Play again', 'เล่นอีกครั้ง') + '</button><button type="button" class="btn" data-act="cl-solo-x">' + clL('Back to class', 'กลับห้องเรียน') + '</button><button type="button" class="btn ghost" data-act="cl-tab" data-v="board">' + clL('Leaderboard', 'อันดับ') + '</button></div></section></div>';
  }
  const picked = S.pick != null;
  return '<div class="stack cl-v cl-play"><div class="row" style="justify-content:space-between;align-items:center"><button type="button" class="linkbtn small" data-act="cl-solo-x">✕ ' + clL('Stop', 'หยุด') + '</button><span class="small muted">' + (S.i + 1) + ' / ' + S.qs.length + ' · ' + S.pts + ' ' + clL('pts', 'คะแนน') + (S.run > 1 ? ' · ' + S.run + clL(' in a row', ' ติดกัน') : '') + '</span></div>' +
    '<div class="cl-prog"><i style="width:' + (100 * S.i / S.qs.length) + '%"></i></div>' +
    '<section class="card cl-q"><p class="cl-qt">' + esc(q.q) + '</p></section>' +
    '<div class="cl-ans">' + q.o.map((o, j) => { const cls = picked ? (o.k === q.c ? ' ok' : j === S.pick ? ' bad' : ' dim') : '';
      return '<button type="button" class="cl-a' + cls + '" style="--c:' + CL_COL[j] + '" data-act="cl-solo-a" data-v="' + j + '"' + (picked ? ' disabled' : '') + '><span class="cl-shp" aria-hidden="true">' + CL_SHP[j] + '</span><span class="grow">' + esc(o.a) + '</span></button>'; }).join('') + '</div>' +
    (picked ? '<section class="card stack cl-fb ' + (S.right ? 'ok' : 'bad') + '"><b>' + (S.right ? clL('Correct! +', 'ถูก! +') + S.last : clL('Not quite.', 'ยังไม่ถูก')) + '</b>' + (q.e ? '<p style="margin:0">' + esc(q.e) + '</p>' : '') + '<button type="button" class="btn primary" data-act="cl-solo-next" style="align-self:flex-start">' + (S.i + 1 < S.qs.length ? clL('Next', 'ถัดไป') : clL('Finish', 'จบ')) + '</button></section>' : '') + '</div>';
}
function clPrep(q){ const o = clShuffle(q.a.map((a, k) => ({ a, k }))); return { q: q.q, e: q.e, c: q.c, o }; }

/* ---------- live quiz ---------- */
const CL_LT = 20; // seconds per question
function clViewLive(){
  const L = CL.live, set = CL.sets.find(s => s.id === L.sid), host = clHost(), me = clMe();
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
    '<section class="card cl-q"><p class="cl-qt">' + esc(q.q) + '</p></section>' +
    '<div class="cl-ans">' + q.a.map((a, j) => { const cls = rev ? (j === q.c ? ' ok' : my && my.a === j ? ' bad' : ' dim') : my ? (my.a === j ? ' sel' : ' dim') : '';
      return '<button type="button" class="cl-a' + cls + '" style="--c:' + CL_COL[j] + '" data-act="cl-live-a" data-v="' + j + '"' + (rev || my || !mine || host && !mine ? ' disabled' : '') + '><span class="cl-shp" aria-hidden="true">' + CL_SHP[j] + '</span><span class="grow">' + esc(a) + '</span>' + (rev ? '<span class="small">' + players.filter(p => p.qi === L.qi && p.a === j).length + '</span>' : '') + '</button>'; }).join('') + '</div>' +
    (rev ? '<section class="card stack cl-fb ' + (my && my.ok ? 'ok' : 'bad') + '">' + (mine ? '<b>' + (my && my.ok ? clL('Correct! +', 'ถูก! +') + my.pts : my ? clL('Not this time.', 'ครั้งนี้ยังไม่ถูก') : clL('No answer.', 'ไม่ได้ตอบ')) + '</b>' : '') + (q.e ? '<p style="margin:0">' + esc(q.e) + '</p>' : '') + lb(5) + '</section>'
      : my ? '<p class="small muted" style="margin:0;text-align:center">' + clL('Answer locked in. Waiting for the others…', 'ล็อกคำตอบแล้ว รอคนอื่น…') + '</p>' : !mine && !host ? '<button type="button" class="btn primary" data-act="cl-live-in" style="align-self:center">' + clL('Join the quiz', 'เข้าร่วมควิซ') + '</button>' : '') +
    (host ? '<div class="row" style="gap:8px">' + (rev ? '<button type="button" class="btn primary" data-act="cl-live-next">' + (L.qi + 1 < set.qs.length ? clL('Next question', 'ข้อถัดไป') : clL('Show final results', 'แสดงผลสุดท้าย')) + '</button>' : '<button type="button" class="btn primary" data-act="cl-live-rev">' + clL('Reveal answer', 'เฉลย') + '</button>') + '</div>' : '') + '</div>';
}
let CL_TICK = null;
function clTick(){ clearInterval(CL_TICK); CL_TICK = setInterval(() => {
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
      case 'cl-back': clStop(); CL.cid = null; CL.cls = null; CL.lv = null; CL.solo = null; CL.idx = null; render(); return true;
      case 'cl-tab': CL.tab = v; CL.solo = null; CL.edit = null; render(); return true;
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
        const id = E.id === 'new' ? clCode(16).toLowerCase() : E.id; await F.setDoc(clRef('classes', CL.cid, 'sets', id), { t, qs: p.qs, by: clName(), at: Date.now() }); CL.edit = null; toast(clL('Set saved.', 'บันทึกชุดแล้ว')); render(); return true; }
      case 'cl-del-set': if (!confirmInline(b, clL('Tap again to delete', 'แตะอีกครั้งเพื่อลบ'))) return true; await F.deleteDoc(clRef('classes', CL.cid, 'sets', v)); CL.edit = null; render(); return true;
      case 'cl-solo': { const s = CL.sets.find(x => x.id === v); if (!s || !(s.qs || []).length) return true; CL.solo = { sid: s.id, qs: clShuffle(s.qs).map(clPrep), i: 0, ok: 0, pts: 0, run: 0, pick: null }; CL.tab = 'play'; render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-solo-a': { const S = CL.solo, q = S.qs[S.i]; if (!S || S.pick != null) return true; S.pick = +v; S.right = q.o[+v].k === q.c; if (S.right){ S.run++; S.ok++; S.last = 10 + Math.min(10, (S.run - 1) * 2); S.pts += S.last; try { sfx('ok'); } catch(e){} } else { S.run = 0; try { sfx('no'); } catch(e){} } render(); return true; }
      case 'cl-solo-next': { const S = CL.solo; S.i++; S.pick = null; if (S.i >= S.qs.length){ const pct = Math.round(100 * S.ok / S.qs.length), bd = []; if (!(clMyScore().b || []).includes('first')) bd.push('first'); if (pct === 100) bd.push('perfect');
          render(); try { S.res = await clAddPoints(S.pts, { sid: S.sid, pct, b: bd }); } catch(e){ S.saveErr = clErr(e); } } render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-solo-x': CL.solo = null; render(); return true;
      case 'cl-live-start': { const s = CL.sets.find(x => x.id === v); if (!s) return true; const rid = clCode(10).toLowerCase(); CL.lv = { rid, shown: Date.now() };
        await F.setDoc(clRef('classes', CL.cid, 'live', 'now'), { sid: s.id, title: s.t, rid, st: 'lobby', qi: -1, host: me, at: Date.now() }); clTick(); render(); return true; }
      case 'cl-live-join': { CL.lv = { rid: CL.live.rid, shown: Date.now() }; clTick(); render(); window.scrollTo({ top: 0 }); return true; }
      case 'cl-live-in': { CL.lv = CL.lv || { rid: CL.live.rid, shown: Date.now() }; await clMyAns({ rid: CL.live.rid, n: clName(), tot: 0, qi: -1 }); return true; }
      case 'cl-live-next': { const L = CL.live, s = CL.sets.find(x => x.id === L.sid); const n = L.st === 'lobby' ? 0 : L.qi + 1; if (CL.lv) CL.lv.auto = null;
        if (n >= (s.qs || []).length) await clLive({ st: 'end' }); else await clLive({ st: 'q', qi: n, t: Date.now() }); return true; }
      case 'cl-live-rev': if (CL.lv) CL.lv.auto = CL.live.qi; await clLive({ st: 'rev' }); return true;
      case 'cl-live-a': { const L = CL.live, s = CL.sets.find(x => x.id === L.sid), q = s.qs[L.qi], mine = CL.ans.find(a => a.id === me && a.rid === L.rid); if (!mine || mine.qi === L.qi || L.st !== 'q') return true;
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
  if (kind === 'cl-join'){ const code = (document.getElementById('cl-code').value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); CL.join = { code };
    if (code.length !== 8){ CL.join.msg = clL('Codes have 8 letters and numbers.', 'รหัสมี 8 ตัวอักษรและตัวเลข'); render(); return true; }
    CL.busy = true; render();
    try { const inv = await clLookup(code); CL.busy = false; if (!inv) CL.join.msg = clL('No class has that code. Check it with the owner.', 'ไม่มีห้องเรียนที่ใช้รหัสนี้ ตรวจสอบกับเจ้าของห้อง'); else if ((CL.idx || {})[inv.c] && CL.idx[inv.c].st === 'in'){ CL.join = null; clOpen(inv.c); return true; } else CL.join.inv = inv; } catch(e){ CL.busy = false; CL.join.msg = clErr(e); }
    render(); return true; }
  return false;
}
function confirmInline(b, txt){ if (!b) return true; if (b.dataset.armed === '1') return true; b.dataset.armed = '1'; const o = b.innerHTML; b.textContent = txt; setTimeout(() => { if (b.isConnected){ b.dataset.armed = ''; b.innerHTML = o; } }, 3500); return false; }
