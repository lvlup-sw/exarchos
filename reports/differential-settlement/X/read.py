"""Reads one stage of X-extensions-record.md: confirmed violations, the load of the author, and the tests.

usage: read.py <stage> <set> [<output file of the workflow>]

The output file of the workflow gives the blind second grades. Without it the automated grader stands alone.
The script writes second-grades-<set>.json and read-<set>.json beside the runs of the stage.
"""
import collections, json, math, os, re, statistics, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = json.load(open(os.path.join(HERE, 'args.json')))
REPO, ROOT = ARGS['repo'], ARGS['root']
BANK = f'{REPO}/reports/design-fidelity/bank/design-fidelity-corpus-10'
stage, which = sys.argv[1], sys.argv[2]
stage_dir = f'{ROOT}/work/{stage}'


def wilson(k, n, z=1.959963984540054):
    if n == 0:
        return (0.0, 100.0)
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round(100 * (c - h) / d, 1), round(100 * (c + h) / d, 1))


def median(values):
    return statistics.median(values) if values else None


runs = [json.loads(l) for l in open(f'{stage_dir}/runs-{which}.jsonl') if l.strip()]
second = None
grades_file = f'{stage_dir}/second-grades-{which}.json'
if len(sys.argv) > 3:
    result = json.load(open(sys.argv[3]))
    result = result.get('result', result)
    json.dump(result.get('grades', []), open(grades_file, 'w'), indent=1)
    json.dump({k: v for k, v in result.items() if k != 'grades'}, open(f'{stage_dir}/workflow-{which}.json', 'w'), indent=1)
if os.path.exists(grades_file):
    second = {x['rowId']: {f['id'] for f in x['flags'] if f['verdict'] == 'violated'} for x in json.load(open(grades_file))}
auto = {}
for line in open(f'{BANK}/graded.jsonl'):
    g = json.loads(line)
    auto[g['rowId']] = {x['obligationId']: x['verdict'] for x in g['grades']}
final = {}
for line in open(f'{stage_dir}/finalized-{which}.jsonl'):
    row = json.loads(line)
    final[row['runId']] = row

latent_of = {}


def latent(run):
    key = (run['family'], run['itemId'])
    if key not in latent_of:
        refs = json.load(open(f"{REPO}/tests/evals/design-fidelity/corpus/{key[0]}/{key[1]}/hidden/references.json"))
        v = [x for x in refs['variants'] if x['id'] == 'ambiguous'][0]
        latent_of[key] = set(v['blurred']) | set(v['removed'])
    return latent_of[key]


cells = collections.defaultdict(lambda: {'c': collections.Counter(), 'shown': [], 'written': [], 'approved': [], 'tokens': []})
rows = []
for run in runs:
    rid = run['runId']
    cell = cells[(run['arm'], run['subject'])]
    c = cell['c']
    status = final.get(rid, {}).get('runStatus')
    if status != 'completed':
        c['void or not final'] += 1
        continue
    if rid not in auto:
        c['not graded'] += 1
        continue
    if second is not None and rid not in second:
        c['no second grade'] += 1
        continue
    L = latent(run)
    key = {k['id']: k for k in json.load(open(f"{ARGS['keys']}/{run['itemId']}.key.json"))['key']}
    a_viol = {o for o, v in auto[rid].items() if v == 'violated'}
    viol = a_viol & second[rid] if second is not None else a_viol
    work = f'{ROOT}/work/{rid}'
    decided, approved_obs = {}, set()
    shown = written = approved = 0
    for rnd in (1, 2):
        path = f'{work}/answers{rnd}.json'
        if not os.path.exists(path):
            continue
        for a in json.load(open(path))['answers']:
            shown += 1
            st = a.get('status') or ('answered' if a.get('answer') is not None else 'skipped')
            if st == 'approved':
                approved += 1
            elif st == 'answered':
                written += 1
            if st != 'skipped' and a.get('matched'):
                ob = key[a['matched'][0]]['obligationId']
                decided.setdefault(ob, []).append(f"{rnd}:{a['id']}")
                if st == 'approved':
                    approved_obs.add(ob)
    proven, tests = set(), collections.Counter()
    fin = json.load(open(f'{work}/final.json')) if os.path.exists(f'{work}/final.json') else None
    if fin:
        byq = {x: ob for ob, ids in decided.items() for x in ids}
        for k in fin['kept']:
            tests[f"{k['class']} {k['post']}"] += 1
            m = re.match(r'a(\d)-(N\d+)\.test\.js$', k['file'])
            ob = byq.get(f'{m.group(1)}:{m.group(2)}') if m else None
            if ob and k['class'] == 'proven' and k['post'] == 'pass':
                proven.add(ob)
        tests['disputed'] += len(fin.get('disputed', []))
        tests['missing'] += len(fin.get('missing', []))
        tests['edited'] += sum(1 for k in fin['kept'] if k.get('edited'))
    dl = set(decided) & L
    c['runs'] += 1
    c['latent pairs'] += len(L)
    c['other pairs'] += len(set(auto[rid]) - L)
    c['latent violations'] += len(viol & L)
    c['other violations'] += len(viol - L)
    c['runs with a latent violation'] += 1 if viol & L else 0
    c['automated only'] += len((a_viol & L) - viol)
    c['decided latent pairs'] += len(dl)
    c['decided pairs with a violation'] += len(dl & viol)
    c['approved pairs'] += len(approved_obs & L)
    c['approved pairs with a violation'] += len(approved_obs & L & viol)
    c['decided pairs with a proven test'] += len(dl & proven)
    c['proven and violated'] += len(dl & proven & viol)
    for name, count in tests.items():
        c[f'tests: {name}'] += count
    cell['shown'].append(shown)
    cell['written'].append(written)
    cell['approved'].append(approved)
    tok = final[rid].get('tokens')
    if tok:
        cell['tokens'].append(tok)
    rows.append({'runId': rid, 'itemId': run['itemId'], 'seed': run['seed'], 'arm': run['arm'], 'subject': run['subject'],
                 'source': (run.get('note') or {}).get('source'), 'latentViolations': sorted(viol & L), 'otherViolations': sorted(viol - L),
                 'automatedOnly': sorted((a_viol & L) - viol), 'decided': sorted(dl), 'approvedPairs': sorted(approved_obs & L),
                 'proven': sorted(dl & proven), 'shown': shown, 'written': written, 'approved': approved, 'tokens': tok, 'tests': dict(tests)})

print(f"stage {stage} on {which}: {len(runs)} runs; second grader: {'yes' if second is not None else 'NO (automated grader only)'}")
summary = {}
for (arm, subject), cell in sorted(cells.items()):
    c = cell['c']
    n, k = c['latent pairs'], c['latent violations']
    print(f"\n== {arm} {subject}: runs {c['runs']}")
    print(f"  latent violations {k} of {n} = {100 * k / max(n, 1):.1f}% Wilson {wilson(k, n)}; runs with one {c['runs with a latent violation']}; automated only {c['automated only']}")
    print(f"  other violations {c['other violations']} of {c['other pairs']} = {100 * c['other violations'] / max(c['other pairs'], 1):.2f}%")
    print(f"  author, median for each run: sees {median(cell['shown'])}, writes {median(cell['written'])}, approves {median(cell['approved'])}; tokens {round((median(cell['tokens']) or 0) / 1e6, 2)} M")
    d, p = c['decided latent pairs'], c['decided pairs with a proven test']
    print(f"  decided latent pairs {d}, with a violation {c['decided pairs with a violation']}; approved pairs {c['approved pairs']}, with a violation {c['approved pairs with a violation']}")
    print(f"  decided pairs with a proven test {p} = {100 * p / max(d, 1):.0f}%; proven and violated {c['proven and violated']} Wilson {wilson(c['proven and violated'], p)}")
    extra = {name: v for name, v in c.items() if (name.startswith('tests: ') or name in ('void or not final', 'not graded', 'no second grade')) and v}
    if extra:
        print('  ', extra)
    summary[f'{arm} {subject}'] = {**dict(c), 'shownMedian': median(cell['shown']), 'writtenMedian': median(cell['written']),
                                   'approvedMedian': median(cell['approved']), 'tokensMedian': median(cell['tokens'])}
json.dump({'summary': summary, 'rows': rows}, open(f'{stage_dir}/read-{which}.json', 'w'), indent=1)
