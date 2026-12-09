#!/usr/bin/env python3
"""Build pastqs.js from the tagged past-paper lists in /home/claude/pq/<UNIT>.txt.
Each file: '## <session>' then lines 'Q<n>|p<page>|<marks>|<topic idx,...>'. Checks marks add up per paper."""
import json, glob, os, re, sys
OUT = sys.argv[1] if len(sys.argv) > 1 else '/home/claude/ial-study-hub/pastqs.js'
TOTAL = {'WBI11': 80, 'WBI12': 80, 'WBI14': 90, 'WBI15': 90, 'WCH11': 80, 'WCH12': 80, 'WCH14': 90, 'WCH15': 90, 'WPH11': 80, 'WPH12': 80, 'WPH14': 90, 'WPH15': 90, **{u: 75 for u in ['WMA11','WMA12','WMA13','WMA14','WME01','WME02','WME03','WST01','WST02','WST03','WFM01','WFM02','WFM03','WDM11']}}
data, warn = {}, []
for f in sorted(glob.glob('/home/claude/pq/*.txt')):
    u = os.path.basename(f)[:-4]; cur = None; papers = {}
    for line in open(f, encoding='utf8'):
        line = line.strip()
        if not line: continue
        if line.startswith('## '): cur = line[3:].strip(); papers[cur] = []; continue
        m = re.match(r'Q(\d+)\|p(\d+)\|(\d+)\|([\d,]*)$', line)
        if not m: warn.append(f'{u} {cur}: bad line {line}'); continue
        t = [int(x) for x in m.group(4).split(',') if x != '']
        if not t: warn.append(f'{u} {cur} Q{m.group(1)}: no topic')
        papers[cur].append([int(m.group(1)), int(m.group(2)), int(m.group(3)), t])
    for s, qs in papers.items():
        tot = sum(q[2] for q in qs)
        if u in TOTAL and tot != TOTAL[u]: warn.append(f'{u} {s}: marks {tot} != {TOTAL[u]}')
    msf = f'/home/claude/ms/{u}.txt'
    if os.path.exists(msf):
        ms, cs = {}, None
        for line in open(msf, encoding='utf8'):
            line = line.strip()
            if line.startswith('## '): cs = line[3:].strip(); ms[cs] = {}; continue
            for tok in line.split():
                a, b = tok.split(':'); ms[cs][int(a)] = int(b)
        for s, qs in papers.items():
            pg = ms.get(s, {}); prev = 0
            for q in qs:
                mp = pg.get(q[0], 0)
                if mp and mp < prev: warn.append(f'{u} {s} Q{q[0]}: mark-scheme page {mp} before previous {prev}'); mp = 0
                if mp: prev = mp; q.append(mp)
            if not pg: warn.append(f'{u} {s}: no mark-scheme pages')
    data[u] = papers
js = ('/* Past-paper questions tagged by topic, built by IAL Revise from the question papers (build/pastqs.py).\n'
      '   PAST_Q[unit][session] = [[question, start page, marks, [topic indexes], mark-scheme page], ...]. Question papers (c) Pearson Education;\n'
      '   links open the paper where the site already links it (Pearson, Physics & Maths Tutor or PaperLords). */\n'
      'var PAST_Q = ' + json.dumps(data, separators=(',', ':')) + ';\n')
open(OUT, 'w', encoding='utf8').write(js)
n = sum(len(q) for u in data.values() for q in u.values())
print(f'{len(data)} units, {sum(len(u) for u in data.values())} papers, {n} questions, {len(js)//1024} KB')
for w in warn: print('WARN', w)
