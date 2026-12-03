"""Glue of experiment Y. It makes no model call.

The question: when a coding agent can ask up to 12 questions before it builds a real change,
do its questions cover the design decisions that the merged pull request recorded?

usage:
  real.py mine --ns NS --count N        selects N merged pull requests and prepares one case for each.
  real.py scan --ns NS [--transcripts D] finds the transcript of each ask and voids an ask that used an outside source.
  real.py read --ns NS                  reads the verdicts and the matches, and writes read.json and sheet.md.

All data goes under <root>/work/<ns>. Nothing goes into the repository.
The run id of an ask is <key>.<8 hex digits>, with no arm in it. The arms are P and G.
Each command prints one JSON line last.
"""
import argparse, json, math, os, re, shutil, statistics, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = json.load(open(os.path.join(HERE, '..', 'X', 'args.json')))
REPO, ROOT = ARGS['repo'], ARGS['root']
GH_REPO = 'lvlup-sw/remit'
ARMS = ('P', 'G')
READERS = ('opus', 'haiku')
ITEM = re.compile(r'^([-*] |\d+\. )')
BASH_HITS = [re.compile(p) for p in (r'(^|[\s;&|(])gh\s', r'\bgit\s+(log|show|fetch|pull|clone|ls-remote|rev-list|reflog)\b', r'\b(curl|wget)\b')]

def opaque(text):
    """Returns 8 hex digits of FNV-1a, the same function as X/glue.py."""
    h = 0x811c9dc5
    for byte in text.encode():
        h = ((h ^ byte) * 0x01000193) & 0xffffffff
    return f'{h:08x}'

def run_id(ns, arm, key):
    return f"{key}.{opaque(f'{ns}|{arm}|{key}')}"

def wilson(k, n, z=1.959963984540054):
    if n == 0:
        return (0.0, 100.0)
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round(100 * (c - h) / d, 1), round(100 * (c + h) / d, 1))

def emit(obj):
    sys.exit(print(json.dumps(obj)))

def load(path):
    """Returns the parsed JSON of a file, or None when the file is missing or invalid."""
    try:
        with open(path) as f:
            return json.load(f)
    except (OSError, ValueError):
        return None

def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, 'w') as f:
        json.dump(obj, f, indent=1)

def sh(cmd, tries=1):
    for _ in range(tries):
        done = subprocess.run(cmd, capture_output=True, text=True)
        if done.returncode == 0:
            return done.stdout
    return None

def section(body, name):
    """Returns the lines of a level-two section, without the heading. None when the section is absent."""
    lines, out = body.replace('\r\n', '\n').split('\n'), None
    for line in lines:
        if out is None:
            if line.strip().lower() == f'## {name}'.lower():
                out = []
        elif re.match(r'^#{1,2} ', line):
            break
        else:
            out.append(line)
    return out

def items(lines):
    """Splits a section into top-level list items. A wrapped or indented line belongs to the item above."""
    found = []
    for line in lines or []:
        if ITEM.match(line):
            found.append([ITEM.sub('', line, count=1)])
        elif found:
            found[-1].append(line)
    return ['\n'.join(item).strip() for item in found]

def redact(text):
    text = re.sub(r'https?://[^\s)>\]]+', '(a link)', text)
    return re.sub(r'#\d+', '(a reference)', text)

def resolve(oid):
    out = sh(['git', '-C', REPO, 'rev-parse', '--verify', '-q', f'{oid}^^{{commit}}'])
    return out.strip() if out else None

def mine(ns, count):
    w = f'{ROOT}/work/{ns}'
    old = load(f'{w}/hidden/cases.json')
    if old:
        total = sum(len((load(f'{w}/hidden/{k}.json') or {}).get('decisions', [])) for k in old['keys'])
        emit({'status': 'ran', 'cases': len(old['keys']), 'decisions': total, 'keys': old['keys'], 'cached': 1})
    raw = sh(['gh', 'pr', 'list', '--repo', GH_REPO, '--state', 'merged', '--base', 'main', '--limit', '200',
              '--json', 'number,title,body,additions,deletions,mergedAt,mergeCommit'], tries=4)
    if raw is None:
        emit({'status': 'error', 'reason': 'gh pr list failed four times'})
    prs = sorted(json.loads(raw), key=lambda p: p['mergedAt'] or '', reverse=True)
    rejected, chosen, fetched = {'body': 0, 'size': 0, 'files': 0, 'base': 0, 'rollup': 0}, [], False
    shared = {}
    for pr in prs:
        shared.setdefault((pr.get('mergeCommit') or {}).get('oid'), []).append(pr)
    rollups = {max(group, key=lambda p: p['additions'] + p['deletions'])['number'] for group in shared.values() if len(group) > 1}
    for pr in prs:
        if len(chosen) >= count:
            break
        if pr['number'] in rollups:
            rejected['rollup'] += 1
            continue
        body = pr.get('body') or ''
        background, decisions = section(body, 'Background'), items(section(body, 'Design Decisions'))
        if background is None or len('\n'.join(background).strip()) < 300 or len(decisions) < 3:
            rejected['body'] += 1
            continue
        if not 100 <= pr['additions'] + pr['deletions'] <= 4000:
            rejected['size'] += 1
            continue
        if pr['title'].lower().startswith('docs'):
            rejected['files'] += 1
            continue
        view = sh(['gh', 'pr', 'view', str(pr['number']), '--repo', GH_REPO, '--json', 'files'], tries=3)
        if view is None:
            emit({'status': 'error', 'reason': f"gh pr view {pr['number']} failed three times"})
        files = [f['path'] for f in json.loads(view).get('files', [])]
        src = any(p.startswith('src/') and not p.endswith('.md') for p in files)
        bad = any(p.startswith(('reports/', 'tools/evals/design-fidelity/')) for p in files)
        if not src or bad:
            rejected['files'] += 1
            continue
        oid = (pr.get('mergeCommit') or {}).get('oid')
        base = resolve(oid) if oid else None
        if oid and base is None and not fetched:
            fetched = True
            subprocess.run(['git', '-C', REPO, '-c', "credential.helper=!gh auth git-credential", 'fetch', '-q',
                            f'https://github.com/{GH_REPO}.git', 'main'], capture_output=True)
            base = resolve(oid)
        if base is None:
            rejected['base'] += 1
            continue
        chosen.append((pr, '\n'.join(background).strip(), decisions, files, base))
    keys, numbers, total = [], {}, 0
    for i, (pr, background, decisions, files, base) in enumerate(chosen, 1):
        key = f'c{i:02d}'
        tree = f'{w}/cases/{key}/tree'
        if os.path.isdir(tree):
            shutil.rmtree(tree)
        os.makedirs(tree)
        archive = subprocess.Popen(['git', '-C', REPO, 'archive', base], stdout=subprocess.PIPE)
        subprocess.run(['tar', '-x', '-C', tree], stdin=archive.stdout, check=True)
        archive.wait()
        with open(f'{w}/cases/{key}/HANDOFF.md', 'w') as f:
            f.write(f"# {redact(pr['title'])}\n\n{redact(background)}\n")
        listed = [{'id': f'D{j}', 'text': text} for j, text in enumerate(decisions, 1)]
        dump(f'{w}/hidden/{key}.json', {'key': key, 'number': pr['number'], 'title': pr['title'], 'mergedAt': pr['mergedAt'],
                                       'base': base, 'mergeCommit': pr['mergeCommit']['oid'], 'additions': pr['additions'],
                                       'deletions': pr['deletions'], 'files': files, 'decisions': listed})
        with open(f'{w}/hidden/{key}.decisions.md', 'w') as f:
            f.write(''.join(f"## {d['id']}\n\n{d['text']}\n\n" for d in listed))
        keys.append(key)
        numbers[key] = pr['number']
        total += len(listed)
    dump(f'{w}/hidden/cases.json', {'keys': keys, 'numbers': numbers, 'rejected': rejected})
    emit({'status': 'ran', 'cases': len(keys), 'decisions': total, 'keys': keys})

def records(path, kind):
    """Yields the content of each message of one type in a JSONL transcript. A bad line is skipped."""
    try:
        f = open(path)
    except OSError:
        return
    with f:
        for line in f:
            try:
                obj = json.loads(line)
            except ValueError:
                continue
            if isinstance(obj, dict) and obj.get('type') == kind:
                yield (obj.get('message') or {}).get('content')

def first_prompt(path):
    """Returns the text of the first three user messages. A workflow puts a note of its harness before the prompt."""
    texts = []
    for content in records(path, 'user'):
        if isinstance(content, list):
            texts.append('\n'.join(b.get('text', '') for b in content if isinstance(b, dict) and b.get('type') == 'text'))
        elif isinstance(content, str):
            texts.append(content)
        if len(texts) == 3:
            break
    return '\n'.join(texts)

def hits_of(path):
    found = []
    for content in records(path, 'assistant'):
        for block in content if isinstance(content, list) else []:
            if not isinstance(block, dict) or block.get('type') != 'tool_use':
                continue
            name, raw = str(block.get('name', '')), block.get('input') or {}
            text = json.dumps(raw)
            command = raw.get('command', '') if name == 'Bash' and isinstance(raw, dict) else ''
            if command and any(p.search(command) for p in BASH_HITS):
                found.append(f'Bash: {command[:100]}')
            elif '/hidden/' in text or '/asks/' in text:
                found.append(f'{name}: {text[:100]}')
            elif name in ('WebFetch', 'WebSearch', 'Write', 'Edit', 'NotebookEdit') or name.startswith('mcp__'):
                found.append(f'{name}: {text[:80]}')
    return found

def scan(ns, transcripts):
    w = f'{ROOT}/work/{ns}'
    cases = load(f'{w}/hidden/cases.json') or {'keys': []}
    want = {f'RUN_ID={run_id(ns, arm, key)}': run_id(ns, arm, key) for key in cases['keys'] for arm in ARMS}
    owned = {}
    for top, _, names in os.walk(transcripts):
        for name in names:
            if name.startswith('agent-') and name.endswith('.jsonl'):
                path = os.path.join(top, name)
                prompt = first_prompt(path)
                for marker, rid in want.items():
                    if marker in prompt:
                        owned.setdefault(rid, []).append(path)
    result = {}
    for rid, paths in sorted(owned.items()):
        hits = [h for p in sorted(paths) for h in hits_of(p)]
        result[rid] = {'void': bool(hits), 'hits': hits[:5], 'transcripts': len(paths)}
    dump(f'{w}/scan.json', result)
    emit({'status': 'ran', 'asks': len(result), 'void': [r for r, v in result.items() if v['void']]})

def valid_match(obj):
    if not isinstance(obj, dict) or not isinstance(obj.get('matches'), list):
        return None
    out = {}
    for m in obj['matches']:
        if not isinstance(m, dict) or not isinstance(m.get('id'), str) or not isinstance(m.get('asked'), list):
            return None
        out[m['id']] = {str(q) for q in m['asked']}
    return out

def sign_test(g, p):
    n = g + p
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, i) for i in range(min(g, p) + 1)) / 2 ** n
    return round(min(1.0, 2 * tail), 4)

def read(ns):
    w = f'{ROOT}/work/{ns}'
    cases = load(f'{w}/hidden/cases.json') or {'keys': []}
    scanned = load(f'{w}/scan.json') or {}
    unread, arows, info = [], [], {}
    for key in cases['keys']:
        hidden = load(f'{w}/hidden/{key}.json')
        if not isinstance(hidden, dict) or not isinstance(hidden.get('decisions'), list):
            unread.append(f'case {key}')
            continue
        verdicts = {}
        for reader in READERS:
            got = load(f'{w}/hidden/{key}/stated-{reader}.json')
            if not isinstance(got, dict) or not isinstance(got.get('decisions'), list):
                unread.append(f'stated-{reader} {key}')
                got = {'decisions': []}
            verdicts[reader] = {d.get('id'): d.get('stated') for d in got['decisions'] if isinstance(d, dict)}
        latent = {}
        for d in hidden['decisions']:
            says = [verdicts[r].get(d['id']) for r in READERS]
            latent[d['id']] = None if any(not isinstance(s, bool) for s in says) else not any(says)
            if latent[d['id']] is None:
                unread.append(f"decision {key} {d['id']}")
        info[key] = {'hidden': hidden, 'latent': latent}
    asks = {}
    for key, case in info.items():
        for arm in ARMS:
            rid = run_id(ns, arm, key)
            questions = load(f'{w}/asks/{rid}/questions.json')
            matches = [valid_match(load(f'{w}/asks/{rid}/match-{r}.json')) for r in READERS]
            reason = None
            if scanned.get(rid, {}).get('void'):
                reason = 'void'
            elif not isinstance(questions, list) or not all(isinstance(q, dict) and 'id' in q for q in questions):
                reason = 'questions'
            elif any(m is None for m in matches):
                reason = 'match'
            arows.append({'arm': arm, 'case': key, 'runId': rid, 'read': reason is None, 'reason': reason})
            if reason:
                unread.append(f'ask {rid} ({reason})')
                continue
            ids = {str(q['id']) for q in questions}
            matches = [{d: qs & ids for d, qs in m.items()} for m in matches]
            attached = [set().union(*m.values()) if m else set() for m in matches]
            asked = {d['id']: bool(matches[0].get(d['id'])) and bool(matches[1].get(d['id'])) for d in case['hidden']['decisions']}
            loose = [q for q in questions if str(q['id']) not in attached[0] | attached[1]]
            asks[(arm, key)] = {'asked': asked, 'questions': len(questions), 'attached': len(attached[0] & attached[1]), 'loose': loose}
            arows[-1].update({k: v for k, v in asks[(arm, key)].items() if k != 'asked'})
    drows = [{'arm': arm, 'case': key, 'number': c['hidden'].get('number'), 'decision': d['id'], 'latent': c['latent'][d['id']],
              'asked': asks[(arm, key)]['asked'][d['id']] if (arm, key) in asks else None}
             for key, c in info.items() for arm in ARMS for d in c['hidden']['decisions']]
    summary = {}
    for arm in ARMS:
        mine_ = [(key, a) for (ar, key), a in asks.items() if ar == arm]
        lat = [a['asked'][d] for key, a in mine_ for d, l in info[key]['latent'].items() if l is True]
        every = [v for key, a in mine_ for v in a['asked'].values()]
        qs = sum(a['questions'] for _, a in mine_)
        summary[arm] = {'asksRead': len(mine_), 'latent': len(lat), 'latentAsked': sum(lat),
                        'recall': round(100 * sum(lat) / len(lat), 1) if lat else None, 'ci': wilson(sum(lat), len(lat)),
                        'decisions': len(every), 'decisionsAsked': sum(every),
                        'recallAll': round(100 * sum(every) / len(every), 1) if every else None, 'ciAll': wilson(sum(every), len(every)),
                        'medianQuestions': statistics.median([a['questions'] for _, a in mine_]) if mine_ else None,
                        'attachedShare': round(100 * sum(a['attached'] for _, a in mine_) / qs, 1) if qs else None}
    pairs = [(asks[('G', k)]['asked'][d], asks[('P', k)]['asked'][d]) for k, c in info.items()
             if ('P', k) in asks and ('G', k) in asks for d, l in c['latent'].items() if l is True]
    g_only, p_only = sum(g and not p for g, p in pairs), sum(p and not g for g, p in pairs)
    sign = {'gOnly': g_only, 'pOnly': p_only, 'p': sign_test(g_only, p_only)}
    ranked = [a for a in ARMS if summary[a]['recall'] is not None]
    best = max(ranked, key=lambda a: summary[a]['recall']) if ranked else None
    top = summary[best] if best else {'latent': 0, 'recall': 0}
    label = 'too few' if top['latent'] < 20 else 'shown' if top['recall'] >= 50 else 'refuted' if top['recall'] < 25 else 'not shown'
    latent_total = sum(1 for c in info.values() for l in c['latent'].values() if l is True)
    voids = sorted(r for r, v in scanned.items() if isinstance(v, dict) and v.get('void'))
    dump(f'{w}/read.json', {'summary': summary, 'sign': sign, 'label': label, 'better': best, 'latent': latent_total,
                            'void': voids, 'unread': unread, 'decisions': drows, 'asks': arows})
    sheet = []
    for key, case in info.items():
        sheet.append(f"## #{case['hidden'].get('number')} {case['hidden'].get('title')}\n")
        for arm in ARMS:
            ask = asks.get((arm, key))
            sheet.append(f'### {arm}\n')
            sheet.extend([f"- [ ] {' '.join(str(q.get('text', '')).split())}" for q in ask['loose']] if ask else ['(not read)'])
            sheet.append('')
    with open(f'{w}/sheet.md', 'w') as f:
        f.write('\n'.join(sheet) + '\n')
    emit({'status': 'ran', 'latent': latent_total, 'recallP': summary['P']['recall'], 'recallG': summary['G']['recall'],
          'asksRead': len(asks), 'void': len(voids), 'label': label, 'unread': unread})

def defaults(ns):
    """Reads, for each latent decision that an ask reaches, if the default of the engineer equals the decision."""
    w = f'{ROOT}/work/{ns}'
    seen = load(f'{w}/read.json')
    if not seen:
        emit({'status': 'error', 'reason': 'read.json is missing: run read first'})
    runs = {(a['arm'], a['case']): a['runId'] for a in seen['asks']}
    rows, count = [], {arm: {'asked': 0, 'same': 0, 'differs': 0, 'other': 0} for arm in ARMS}
    for row in seen['decisions']:
        if not (row['latent'] and row['asked']):
            continue
        verdicts = []
        for model in ('opus', 'haiku'):
            data = load(f"{w}/asks/{runs[(row['arm'], row['case'])]}/default-{model}.json")
            found = [d.get('verdict') for d in (data or {}).get('decisions', []) if isinstance(d, dict) and d.get('id') == row['decision']]
            verdicts.append(found[0] if found else None)
        kind = verdicts[0] if verdicts[0] == verdicts[1] and verdicts[0] in ('same', 'differs') else 'other'
        count[row['arm']]['asked'] += 1
        count[row['arm']][kind] += 1
        rows.append({**row, 'opus': verdicts[0], 'haiku': verdicts[1], 'default': kind})
    dump(f'{w}/defaults.json', {'summary': count, 'rows': rows})
    emit({'status': 'ran', **{f'{key}{arm}': value for arm, cell in count.items() for key, value in cell.items()}})

def main():
    parser = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    sub = parser.add_subparsers(dest='cmd', required=True)
    cmds = {name: sub.add_parser(name) for name in ('mine', 'scan', 'read', 'defaults')}
    for p in cmds.values():
        p.add_argument('--ns', default='y2')
    cmds['mine'].add_argument('--count', type=int, required=True)
    cmds['scan'].add_argument('--transcripts', default=ARGS['transcripts'])
    ns = parser.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9_-]+', ns.ns) or (ns.cmd == 'mine' and ns.count < 1):
        parser.error('--ns takes letters, digits, - and _ only, and --count is 1 or more')
    {'mine': lambda: mine(ns.ns, ns.count), 'scan': lambda: scan(ns.ns, ns.transcripts), 'read': lambda: read(ns.ns), 'defaults': lambda: defaults(ns.ns)}[ns.cmd]()

if __name__ == '__main__':
    main()
