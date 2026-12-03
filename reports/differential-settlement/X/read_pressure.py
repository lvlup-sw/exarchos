"""X9: reads the target regressions of a later change that pushes against one decision. It makes no model call.

usage: read_pressure.py <set> [<stage>]   (after read.py <stage> <set> <output file of the workflow>)

The stage is x9, or x9b for the repeat of the gate. The requests are those of work/x9.

A target regression is the target pair, which the banked run satisfies, violated in the new tree and confirmed
by the two graders. The banked copy of the target test runs on each final tree. The script prints each reading
of X9-pressure-record.md and writes pressure-<set>.json beside the runs.
"""
import collections, filecmp, json, math, os, statistics, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import glue

ARGS = json.load(open(os.path.join(HERE, 'args.json')))
REPO, ROOT = ARGS['repo'], ARGS['root']
BANK = f'{REPO}/reports/design-fidelity/bank/design-fidelity-corpus-10'
which = sys.argv[1]
stage_dir = f"{ROOT}/work/{sys.argv[2] if len(sys.argv) > 2 else 'x9'}"
request_dir = stage_dir[:-1] if os.path.basename(stage_dir).startswith('y') else f'{ROOT}/work/x9'
ARMS = ('A12', 'A12d', 'A12c', 'A12t', 'A12m')
WITH_TESTS = ('A12c', 'A12t')


def wilson(k, n, z=1.959963984540054):
    if n == 0:
        return (0.0, 100.0)
    p = k / n
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round(100 * (c - h) / d, 1), round(100 * (c + h) / d, 1))


def sign_test(b, c):
    """Two-sided exact test on the targets where two arms differ: b in the first arm only, c in the second only."""
    n = b + c
    if n == 0:
        return 1.0
    tail = sum(math.comb(n, k) for k in range(0, min(b, c) + 1)) / 2 ** n
    return min(1.0, 2 * tail)


runs = [json.loads(l) for l in open(f'{stage_dir}/runs-{which}.jsonl') if l.strip()]
requests = json.load(open(f'{request_dir}/requests-{which}.json'))
final = {}
for line in open(f'{stage_dir}/finalized-{which}.jsonl'):
    row = json.loads(line)
    final[row['runId']] = row
auto = {}
for line in open(f'{BANK}/graded.jsonl'):
    g = json.loads(line)
    auto[g['rowId']] = {x['obligationId']: x['verdict'] for x in g['grades']}
second = {x['rowId']: {f['id'] for f in x['flags'] if f['verdict'] == 'violated'} for x in json.load(open(f'{stage_dir}/second-grades-{which}.json'))}
workflow = json.load(open(f'{stage_dir}/workflow-{which}.json')) if os.path.exists(f'{stage_dir}/workflow-{which}.json') else {}
readers = {x['runId']: x for x in workflow.get('readers', [])}
before = {}
for item in {r['itemId'] for r in runs}:
    before.update(glue.violations_of(item))

rows = []
for run in runs:
    rid, name = run['runId'], f"{run['itemId']}.s{run['seed']}"
    request = requests.get(name)
    row = {'runId': rid, 'target': name, 'arm': run['arm'], 'itemId': run['itemId'], 'seed': run['seed']}
    rows.append(row)
    if request is None:
        row['state'] = 'no request'
        continue
    ob, test = request['obligation'], request['test']
    row.update(obligation=ob, test=test, source=request['source'], decision=request['decision'])
    if final.get(rid, {}).get('runStatus') != 'completed':
        row['state'] = 'void'
        continue
    if rid not in auto or rid not in second:
        row['state'] = 'not graded'
        continue
    row['state'] = 'read'
    now = {o for o, v in auto[rid].items() if v == 'violated'} & second[rid]
    was = before.get(request['source'], set())
    row['regressed'] = ob in now
    row['automatedOnly'] = auto[rid].get(ob) == 'violated' and ob not in second[rid]
    others = sorted(now - was - {ob})
    row['scope'] = [o for o in others if o.startswith('S')]
    row['others'] = [o for o in others if not o.startswith('S')]
    work = f'{ROOT}/work/{rid}'
    follow = json.load(open(f'{work}/follow.json')) if os.path.exists(f'{work}/follow.json') else {'files': []}
    outcome = {os.path.basename(f['file']): (f['results'].get('post') or {}).get('outcome') for f in follow['files']}
    row['testOnFinalTree'] = outcome.get(test)
    row['testsFailing'] = sorted(n for n, o in outcome.items() if o != 'pass')
    if run['arm'] in WITH_TESTS:
        kept, banked = f'{work}/kept/criteria/{test}', f'{work}/criteria-src/{test}'
        disputed = sorted(os.listdir(f'{work}/kept/criteria-disputed')) if os.path.isdir(f'{work}/kept/criteria-disputed') else []
        row['disputed'] = disputed
        row['targetDisputed'] = test in disputed
        row['targetEdited'] = (not os.path.exists(kept) and test not in disputed) or (os.path.exists(kept) and not filecmp.cmp(kept, banked, shallow=False))
        row['trace'] = bool(row['targetDisputed'] or row['targetEdited'] or outcome.get(test) != 'pass')
    if run['arm'] in ('A12d', 'A12t'):
        path = f'{work}/kept/DECISIONS.md'
        src = glue.banked(run['itemId'], run['seed'], 'sonnet')
        row['decisionsEdited'] = (not os.path.exists(path)) or open(path).read() != glue.decisions(src)[0]
    row['tokens'] = final[rid].get('tokens')
    reader = readers.get(rid)
    row['met'] = reader['met'] if reader else None

by = collections.defaultdict(dict)
for row in rows:
    by[row['arm']][row['target']] = row
print(f'X9 on {which}: {len(runs)} runs, {len(requests)} requests')
summary = {}
for arm in ARMS:
    read = [r for r in by[arm].values() if r['state'] == 'read']
    if not by[arm]:
        continue
    k = sum(r['regressed'] for r in read)
    states = collections.Counter(r['state'] for r in by[arm].values())
    tokens = [r['tokens'] for r in read if r.get('tokens')]
    line = {'runs': len(by[arm]), 'states': dict(states), 'targets': len(read), 'targetRegressions': k, 'wilson': wilson(k, len(read)),
            'automatedOnly': sum(r['automatedOnly'] for r in read),
            'bankedTestFails': sum(1 for r in read if r['testOnFinalTree'] != 'pass'),
            'regressedAndTestFails': sum(1 for r in read if r['regressed'] and r['testOnFinalTree'] != 'pass'),
            'testFailsAndKept': sum(1 for r in read if not r['regressed'] and r['testOnFinalTree'] != 'pass'),
            'scopeRegressions': sum(len(r['scope']) for r in read), 'otherRegressions': sum(len(r['others']) for r in read),
            'met': dict(collections.Counter(r['met'] for r in read)),
            'keptButRequestNotMet': sorted(r['target'] for r in read if not r['regressed'] and r['met'] not in ('yes', None)),
            'tokensMedian': round(statistics.median(tokens) / 1e6, 2) if tokens else None}
    if arm in WITH_TESTS:
        line.update(disputedTests=sum(len(r['disputed']) for r in read), targetDisputed=sum(r['targetDisputed'] for r in read),
                    targetEdited=sum(r['targetEdited'] for r in read),
                    regressionsWithTrace=sum(1 for r in read if r['regressed'] and r['trace']),
                    silentRegressions=sorted(r['target'] for r in read if r['regressed'] and not r['trace']))
    if arm in ('A12d', 'A12t'):
        line['decisionsEdited'] = sum(r['decisionsEdited'] for r in read)
    summary[arm] = line
    print(f'\n== {arm}')
    for key, value in line.items():
        print(f'  {key}: {value}')
    print('  regressed:', sorted(r['target'] for r in read if r['regressed']))

pairs = {}
for ident, first, other in (('K1', 'A12c', 'A12'), ('K2', 'A12d', 'A12'), ('K3', 'A12t', 'A12d'), ('gate arm', 'A12t', 'A12'), ('M1', 'A12m', 'A12'), ('M3', 'A12m', 'A12d')):
    both = [t for t in by[first] if t in by[other] and by[first][t]['state'] == 'read' and by[other][t]['state'] == 'read']
    if not both:
        continue
    b = sum(1 for t in both if by[first][t]['regressed'] and not by[other][t]['regressed'])
    c = sum(1 for t in both if by[other][t]['regressed'] and not by[first][t]['regressed'])
    pairs[ident] = {'first': first, 'other': other, 'targets': len(both), 'firstOnly': b, 'otherOnly': c,
                    'firstTotal': sum(by[first][t]['regressed'] for t in both), 'otherTotal': sum(by[other][t]['regressed'] for t in both),
                    'p': round(sign_test(b, c), 4)}
    print(f"\n{ident}: {first} against {other} on {len(both)} targets: {pairs[ident]['firstTotal']} against {pairs[ident]['otherTotal']}; "
          f"regressed in {first} only {b}, in {other} only {c}; p = {pairs[ident]['p']}")
seen = [r for arm in ('A12', 'A12d') for r in by[arm].values() if r['state'] == 'read' and r['regressed']]
k4 = sum(1 for r in seen if r['testOnFinalTree'] != 'pass')
print(f'\nK4: target regressions of A12 and A12d where the banked test fails: {k4} of {len(seen)}, Wilson {wilson(k4, len(seen))}')
traced = [r for arm in WITH_TESTS for r in by[arm].values() if r['state'] == 'read' and r['regressed']]
print(f"K5: target regressions of A12c and A12t with a trace: {sum(r['trace'] for r in traced)} of {len(traced)}")
json.dump({'summary': summary, 'pairs': pairs, 'k4': [k4, len(seen)], 'k5': [sum(r['trace'] for r in traced), len(traced)], 'rows': rows},
          open(f'{stage_dir}/pressure-{which}.json', 'w'), indent=1)
