#!/usr/bin/env python3
"""Checks every qualifications.pearson.com link in the site's data files and lists the broken ones.

Runs weekly on GitHub Actions (.github/workflows/weekly-papers.yml). Read-only: it never edits a file.
A link counts as broken only if it fails twice (Pearson sometimes times out). 401/403 is listed
separately: Pearson keeps the newest exam series locked for a while, which is expected.
Writes pearson-links-report.md and sets the GitHub output broken=true/false.
"""
import os, re, subprocess, time
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ['papers.js', 'reports.js', 'boundaries.js', 'notes.js', 'decks.js', 'topicqs.js', 'solutions.js', 'oldspec.js', 'practicals.js']


def code(url):
    try:
        out = subprocess.run(['curl', '-s', '-o', '/dev/null', '-w', '%{http_code}', '-I', '-L', '--max-time', '60',
                              '-A', 'Mozilla/5.0 (IAL Revise link check)', url], capture_output=True, text=True, timeout=90).stdout.strip()
        return out or '000'
    except Exception:
        return '000'


def check(url):
    c = code(url)
    if c != '200' and c not in ('401', '403'):
        time.sleep(5)
        c = code(url)
    return url, c


def main():
    where = {}
    for f in FILES:
        p = os.path.join(ROOT, f)
        if not os.path.exists(p):
            continue
        for u in re.findall(r"https://qualifications\.pearson\.com[^'\"\s)\]]+", open(p, encoding='utf-8').read()):
            where.setdefault(u, f)
    with ThreadPoolExecutor(12) as ex:
        res = list(ex.map(check, sorted(where)))
    broken = [(u, c) for u, c in res if c not in ('200', '401', '403')]
    locked = [(u, c) for u, c in res if c in ('401', '403')]
    md = [f'## Pearson links: {len(res)} checked, {len(broken)} broken, {len(locked)} locked', '']
    if broken:
        md += ['### Broken (failed twice)', *[f'- `{where[u]}` · HTTP {c} · {u}' for u, c in broken], '']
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
