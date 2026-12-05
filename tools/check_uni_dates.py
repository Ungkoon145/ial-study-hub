#!/usr/bin/env python3
"""Checks the official admissions-test pages for new booking deadlines and updates unidates.js.

Runs weekly on GitHub Actions (.github/workflows/uni-dates.yml); no AI involved, standard library only.
For each source it first looks for a marker showing the page now covers our entry year. If the marker
is there, it reads the deadline with a strict pattern. A date is only written when the pattern matches;
anything the script can't read is reported for a person to check, never guessed.

  python3 tools/check_uni_dates.py            check and update unidates.js (entry year from unidates.js)
  python3 tools/check_uni_dates.py --selftest check the patterns against the current (2027-entry) pages
Writes a Markdown report to uni-dates-report.md and sets GitHub outputs changed / problems.
"""
import html, os, re, sys, time, urllib.request
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'unidates.js')
MONTHS = {m: i for i, m in enumerate(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august',
                                      'september', 'october', 'november', 'december'], 1)}
ORD = r'(?:st|nd|rd|th)?'


def page_text(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (IAL Revise date check; +https://ungkoon145.github.io/ial-study-hub/)'})
    last = None
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read().decode('utf-8', 'replace')
            break
        except Exception as e:  # network hiccup: wait and retry
            last = e
            time.sleep(10)
    else:
        raise RuntimeError(f'could not open the page ({last})')
    raw = re.sub(r'(?is)<(script|style)\b.*?</\1>', ' ', raw)
    raw = re.sub(r'<[^>]+>', ' ', raw)
    t = html.unescape(raw).replace('–', '-').replace('—', '-').replace('\xa0', ' ')
    return re.sub(r'\s+', ' ', t)


def mkdate(day, month, year):
    m = MONTHS.get(month.lower())
    if not m:
        raise ValueError(f'unknown month {month!r}')
    return date(int(year), m, int(day)).isoformat()


def sources(E):
    """E = university entry year. Y = the year before, when most tests are booked."""
    Y = E - 1
    def one(pat):
        def f(t):
            m = re.search(pat, t, re.I)
            return m and m.groups()
        return f
    return [
        {'name': 'UAT-UK (TMUA, ESAT, TARA)', 'url': 'https://esat-tmua.ac.uk/deadlines/',
         'marker': rf'Deadlines for {E} Entry',
         'keys': {
             'uat-oct': lambda t: (lambda g: g and mkdate(g[0], g[1], Y))(one(rf'Test booking closes for October {Y} (\d{{1,2}}){ORD} ([A-Za-z]+) {Y}')(t)),
             'uat-jan': lambda t: (lambda g: g and mkdate(g[0], g[1], Y))(one(rf'Test booking closes for January {E} (\d{{1,2}}){ORD} ([A-Za-z]+) {Y}')(t)),
         }},
        {'name': 'UCAT', 'url': 'https://www.ucat.ac.uk/about-ucat/ucat-test-dates/',
         'marker': rf'UCAT {Y} Test Dates',
         'keys': {
             'ucat': lambda t: (lambda g: g and mkdate(g[0], g[1], Y))(one(rf'(\d{{1,2}}) ([A-Za-z]+) {Y}\s*(?:\([^)]*\))?\s*Booking deadline')(t)),
         }},
        {'name': 'LNAT', 'url': 'https://lnat.ac.uk/registration/dates-and-deadlines/',
         'marker': rf'entry into university in (?:September|Autumn) {E}',
         'keys': {
             'lnat-ox': lambda t: (lambda g: g and mkdate(g[0], 'September', Y))(one(rf'1 August\s*-\s*(\d{{1,2}}) September {Y}: Register and book')(t)),
             # most other universities: the latest January "register and book by" date on the page
             'lnat-jan': lambda t: (lambda l: l and max(mkdate(d, 'January', E) for d in l))(re.findall(rf'(\d{{1,2}}) January {E}: Register and book', t)),
         }},
        {'name': 'STEP (OCR)', 'url': 'https://www.ocr.org.uk/administration/step-mathematics/key-dates-and-fees/',
         'marker': rf'Key dates {E}',
         'keys': {
             'step': lambda t: (lambda g: g and mkdate(g[0], g[1], E))(one(rf'(\d{{1,2}}) ([A-Za-z]+) {E} STEP registration closes')(t)),
         }},
    ]


def read_entries(js):
    out = {}
    for m in re.finditer(r"\{ k:'([a-z0-9-]+)',[^\n]*", js):
        line = m.group(0)
        d = re.search(r"d:'(\d{4}-\d{2}-\d{2})'", line)
        out[m.group(1)] = {'d': d and d.group(1), 'ok': ' ok:1,' in line, 'line': line}
    return out


def gh_output(**kw):
    p = os.environ.get('GITHUB_OUTPUT')
    if p:
        with open(p, 'a') as f:
            for k, v in kw.items():
                f.write(f'{k}={v}\n')


def main():
    selftest = '--selftest' in sys.argv
    js = open(DATA, encoding='utf-8').read()
    m = re.search(r'\((\d{4}) entry\)', js)
    E = 2027 if selftest else int(m.group(1)) if m else 2028
    entries = read_entries(js)
    report, changes, problems = [], [], []
    expected = {'uat-oct': '2026-09-28', 'uat-jan': '2026-12-21', 'ucat': '2026-09-16',
                'lnat-ox': '2026-09-15', 'lnat-jan': '2027-01-20', 'step': '2027-05-04'}

    for src in sources(E):
        try:
            t = page_text(src['url'])
        except Exception as e:
            problems.append(f"**{src['name']}**: {e}. Check {src['url']}")
            continue
        if not re.search(src['marker'], t, re.I):
            report.append(f"- {src['name']}: no {E}-entry dates published yet.")
            continue
        for key, fn in src['keys'].items():
            try:
                found = fn(t)
            except Exception as e:
                found = None
            if selftest:
                ok = found == expected.get(key)
                report.append(f"- {key}: read {found}, expected {expected.get(key)} {'OK' if ok else 'MISMATCH'}")
                if not ok:
                    problems.append(f'{key}: pattern read {found}, expected {expected.get(key)} ({src["url"]})')
                continue
            cur = entries.get(key)
            if not found:
                problems.append(f"**{src['name']}** now shows {E}-entry dates, but the **{key}** deadline couldn't be read automatically. Please check {src['url']}")
                continue
            if not cur:
                problems.append(f'{key} is missing from unidates.js (found {found} on {src["url"]})')
                continue
            if cur['d'] == found and cur['ok']:
                report.append(f"- {key}: {found} (already confirmed)")
                continue
            if found < date.today().isoformat():
                problems.append(f'{key}: the page shows {found}, which is in the past. Not changed. Check {src["url"]}')
                continue
            new = re.sub(r"d:'\d{4}-\d{2}-\d{2}'(?:, ok:1)?", f"d:'{found}', ok:1", cur['line'], count=1)
            js = js.replace(cur['line'], new, 1)
            changes.append(f"- **{key}**: {cur['d']} ({'confirmed' if cur['ok'] else 'usual date'}) → **{found}** (confirmed on {src['url']})")

    if changes and not selftest:
        open(DATA, 'w', encoding='utf-8').write(js)
        sw = os.path.join(ROOT, 'sw.js')
        if os.path.exists(sw):
            s = open(sw, encoding='utf-8').read()
            s = re.sub(r"const CACHE = 'ial-study-hub-\d+';", "const CACHE = 'ial-study-hub-%s';" % time.strftime('%Y%m%d%H%M%S', time.gmtime()), s)
            open(sw, 'w', encoding='utf-8').write(s)

    md = [f'## Uni prep test deadlines ({E} entry)' + (' — self-test' if selftest else ''), '']
    if changes:
        md += ['### New confirmed dates', *changes, '']
    if problems:
        md += ['### Needs a person to check', *[f'- {p}' for p in problems], '']
    md += ['### All sources', *report]
    text = '\n'.join(md) + '\n'
    open(os.path.join(ROOT, 'uni-dates-report.md'), 'w', encoding='utf-8').write(text)
    if os.environ.get('GITHUB_STEP_SUMMARY'):
        open(os.environ['GITHUB_STEP_SUMMARY'], 'a', encoding='utf-8').write(text)
    print(text)
    gh_output(changed=str(bool(changes)).lower(), problems=str(bool(problems)).lower())
    if selftest and problems:
        sys.exit(1)


if __name__ == '__main__':
    main()
