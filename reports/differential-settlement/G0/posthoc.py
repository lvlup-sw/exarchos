"""Post hoc, not a reading of the record: the rows of G0 again, with the observed value and the reading values in one form."""
import collections, glob, json, math, os, re
R = os.path.expanduser('~/.local/share/remit-ds-r2')
REPO = '/home/reedsalus/Documents/code/lvlup-sw/exarchos/.claude/worktrees/differential-settlement-r2-experiments-f79e90'
answered = json.load(open(f'{REPO}/reports/differential-settlement/R0/latent-answered.json'))

def rgb(text):
    m = re.fullmatch(r'#([0-9a-f]{6})', text.strip().lower())
    return f'rgb({int(m.group(1)[0:2], 16)}, {int(m.group(1)[2:4], 16)}, {int(m.group(1)[4:6], 16)})' if m else text

def norm(value):
    text = str(value).strip()
    text = re.sub(r'^count\s+', '', text)
    return rgb(text).lower()

def observed_form(raw):
    if raw is None: return None
    try: v = json.loads(raw)
    except Exception: return norm(raw)
    if isinstance(v, dict) and v.get('outcome') == 'threw': return None
    if isinstance(v, dict) and v.get('outcome') == 'returned':
        inner = v.get('value')
        return norm(inner if isinstance(inner, str) else json.dumps(inner))
    if isinstance(v, list) and v and isinstance(v[0], str): return norm(v[0])
    return norm(v if isinstance(v, str) else json.dumps(v))

def wilson(k, n, z=1.96):
    if n == 0: return (0.0, 1.0)
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round((c - h) / d, 3), round((c + h) / d, 3))

for subj in ('sonnet', 'opus'):
    viol = {}
    for line in open(f'{REPO}/reports/differential-settlement/R0/R0-A0q-{subj}-grades.confirmed.jsonl'):
        g = json.loads(line); viol[g['rowId']] = {x['obligationId'] for x in g['grades'] if x['verdict'] == 'violated'}
    rows = collections.Counter(); pairs = {}; failed = []; passed_viol = []
    for run in sorted(viol):
        item = run.split('.')[0]
        key = {k['id']: k for k in json.load(open(f'{R}/g0/keys/{item}.key.json'))['key']}
        dec = {d['rank']: d for d in json.load(open(f'{R}/g0/decisions-{subj}-{item}.json'))['decisions']}
        qs = {x['rank']: x for x in json.load(open(f'{R}/s0/questions-{item}.json'))['questions']}
        for ob in answered.get(run, []): pairs[(run, ob)] = []
        for row in json.load(open(f'{R}/g0/settle-{subj}-{run}.json'))['rows']:
            rank = int(re.match(r'R(\d+) ', row['label']).group(1))
            ob = key[dec[rank]['matched'][0]]['obligationId']
            if (run, ob) not in pairs: continue
            obs = observed_form(row.get('observed'))
            accept = norm(dec[rank]['accepted']); reject = {norm(r['value']) for r in qs[rank]['readings']} - {accept}
            outcome = 'unresolved' if obs is None else ('passed' if obs == accept else ('failed' if obs in reject else 'unresolved'))
            rows[outcome] += 1; pairs[(run, ob)].append(outcome)
            if outcome == 'failed': failed.append((run, ob, ob in viol[run], row['label']))
            if outcome == 'passed' and ob in viol[run]: passed_viol.append((run, ob, row['label']))
    v = [(k, o) for k, o in pairs.items() if k[1] in viol[k[0]]]
    real = sum(1 for f in failed if f[2]); caught = sum(1 for k, o in v if 'failed' in o)
    readable = sum(1 for o in pairs.values() if any(x in ('passed', 'failed') for x in o))
    print(subj, 'rows', dict(rows), '| pairs readable', readable, 'of', len(pairs), '| failed rows real', real, 'of', len(failed), wilson(real, len(failed)), '| violated answered pairs with a failed row', caught, 'of', len(v), wilson(caught, len(v)))
    print('   failed rows by point:', dict(collections.Counter((f[3], f[2]) for f in failed)))
    print('   passed rows on a violated pair:', dict(collections.Counter(p[2] for p in passed_viol)))
