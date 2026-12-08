#!/usr/bin/env python3
"""Checks every Pearson, Physics & Maths Tutor (PMT) and PaperLords link in the site's data files and lists the broken ones.

Runs weekly on GitHub Actions (.github/workflows/weekly-papers.yml). Read-only: it never edits a file.
A link counts as broken only if it fails twice (Pearson sometimes times out). 401/403 is listed
separately: Pearson keeps the newest exam series locked for a while, which is expected.
Writes pearson-links-report.md and sets the GitHub output broken=true/false.
"""
import os, re, subprocess, time, zlib, datetime
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ['papers.js', 'reports.js', 'boundaries.js', 'notes.js', 'decks.js', 'topicqs.js', 'solutions.js', 'oldspec.js', 'practicals.js', 'mathnotes.js']
HOSTS = [('Pearson', r"https://qualifications\.pearson\.com[^'\"\s)\]]+"),
         ('Physics & Maths Tutor', r"https://(?:pmt|www)\.physicsandmathstutor\.com[^'\"\s)\]]+"),
         ('PaperLords', r"https://archive\.paperlords\.org[^'\"\s)\]]+")]


def code(url):
    # PMT and PaperLords don't always answer HEAD requests, so ask them for the first byte instead
    head = ['-I'] if 'pearson.com' in url else ['-r', '0-0']
    try:
        out = subprocess.run(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', *head, '-L', '--max-time', '60',
                              '-A', 'Mozilla/5.0 (IAL Revise link check)', url], capture_output=True, text=True, timeout=90).stdout.strip()
        return out or '000'
    except Exception:
        return '000'


def check(url):
    c = code(url)
    if c not in ('200', '206', '401', '403'):
        time.sleep(5)
        c = code(url)
    return url, '200' if c == '206' else c


def main():
    where, host = {}, {}
    for f in FILES:
        p = os.path.join(ROOT, f)
        if not os.path.exists(p):
            continue
        txt = open(p, encoding='utf-8').read()
        for name, rx in HOSTS:
            for u in re.findall(rx, txt):
                where.setdefault(u, f); host[u] = name
    urls = sorted(where)
    pearson = [u for u in urls if host[u] == 'Pearson']
    others = [u for u in urls if host[u] != 'Pearson']
    # PMT has thousands of links: check the topic packs every week and a quarter of the rest in rotation,
    # so every link is checked about once a month without making the weekly run too long.
    wk = datetime.date.today().isocalendar()[1] % 4
    others = [u for u in others if where[u] == 'topicqs.js' or zlib.crc32(u.encode()) % 4 == wk]
    if os.environ.get('GITHUB_EVENT_NAME') == 'push':   # quick self-test after a change to this script
        pearson = pearson[:10]; others = [u for u in others if host[u] != 'PaperLords'][:10] + [u for u in others if host[u] == 'PaperLords'][:5]
    with ThreadPoolExecutor(12) as ex:
        res = list(ex.map(check, pearson))
    with ThreadPoolExecutor(6) as ex:   # gentler on the smaller sites
        res += list(ex.map(check, others))
    broken = [(u, c) for u, c in res if c not in ('200', '401', '403')]
    locked = [(u, c) for u, c in res if c in ('401', '403') and host[u] == 'Pearson']
    broken += [(u, c) for u, c in res if c in ('401', '403') and host[u] != 'Pearson']
    counts = ', '.join(f"{n}: {sum(1 for u, _ in res if host[u] == n)}" for n, _ in HOSTS)
    md = [f'## Links: {len(res)} checked ({counts}; other PMT links are checked in weekly rotation), {len(broken)} broken, {len(locked)} locked by Pearson', '']
    if broken:
        md += ['### Broken (failed twice)', *[f'- {host[u]} · `{where[u]}` · HTTP {c} · {u}' for u, c in broken], '']
    if locked:
        md += [f'### Locked by Pearson (401/403, usually the newest series): {len(locked)}', *[f'- `{where[u]}` · {u}' for u, c in locked[:40]], '']
    text = '\n'.join(md) + '\n'
    open(os.path.join(ROOT, 'pearson-links-report.md'), 'w', encoding='utf-8').write(text)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8').write(text)
    if os.environ.get('GITHUB_OUTPUT'):
        open(os.environ['GITHUB_OUTPUT'], 'a').write(f'broken={str(bool(broken)).lower()}\n')
    print(text[:3000])


if __name__ == '__main__':
    main()
