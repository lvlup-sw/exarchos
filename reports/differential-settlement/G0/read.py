"""G0 of G-guided-record.md: read the rows of the criteria replay against the confirmed violations of R0."""
import collections, json, math, os, re, sys
R = os.path.expanduser('~/.local/share/remit-ds-r2')
REPO = '/home/reedsalus/Documents/code/lvlup-sw/exarchos/.claude/worktrees/differential-settlement-r2-experiments-f79e90'
answered = json.load(open(f'{REPO}/reports/differential-settlement/R0/latent-answered.json'))

def wilson(k, n, z=1.96):
    if n == 0: return (0.0, 1.0)
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return ((c - h) / d, (c + h) / d)

out = {}
for subj in ('sonnet', 'opus'):
    viol = {}
    for line in open(f'{REPO}/reports/differential-settlement/R0/R0-A0q-{subj}-grades.confirmed.jsonl'):
        g = json.loads(line)
        viol[g['rowId']] = {x['obligationId'] for x in g['grades'] if x['verdict'] == 'violated'}
    rows_all = collections.Counter(); rows_ans = collections.Counter(); why = collections.Counter()
    failed_rows = []; pairs = {}; detail = []
    for run in sorted(viol):
        item = run.split('.')[0]
        key = {k['id']: k for k in json.load(open(f'{R}/g0/keys/{item}.key.json'))['key']}
        latent = {k['obligationId'] for k in key.values() if k['stratum'] == 'latent'}
        dec = {d['rank']: d for d in json.load(open(f'{R}/g0/decisions-{subj}-{item}.json'))['decisions']}
        settle = json.load(open(f'{R}/g0/settle-{subj}-{run}.json'))
        ans = set(answered.get(run, []))
        for ob in ans: pairs[(run, ob)] = {'violated': ob in viol[run], 'points': 0, 'clauses': 0, 'outcomes': []}
        for rank, d in dec.items():
            if d['kind'] == 'skip' or not d['matched']: continue
            ob = key[d['matched'][0]]['obligationId']
            if (run, ob) in pairs:
                pairs[(run, ob)]['points'] += 1
        for row in settle['rows']:
            rank = int(re.match(r'R(\d+) ', row['label']).group(1))
            ob = key[dec[rank]['matched'][0]]['obligationId']
            rows_all[row['outcome']] += 1
            obs = row.get('observed')
            kind = 'no value' if obs is None else ('probe error' if '"message"' in str(obs) and '"name"' in str(obs) else 'a value that is no reading')
            if row['outcome'] == 'unresolved': why[kind] += 1
            if (run, ob) in pairs:
                rows_ans[row['outcome']] += 1
                pairs[(run, ob)]['clauses'] += 1; pairs[(run, ob)]['outcomes'].append(row['outcome'])
                if row['outcome'] == 'failed': failed_rows.append((run, ob, ob in viol[run], row['label']))
            elif row['outcome'] == 'failed':
                detail.append((run, ob, ob in viol[run], row['label'], 'not answered in this run'))
    n = len(pairs); v = [p for p in pairs.values() if p['violated']]
    real = sum(1 for f in failed_rows if f[2])
    caught = sum(1 for p in v if 'failed' in p['outcomes'])
    readable = sum(1 for p in pairs.values() if any(o in ('passed', 'failed') for o in p['outcomes']))
    res = {
        'runs': len(viol), 'answeredPairs': n, 'answeredPairsViolated': len(v),
        'pairsWithAPoint': sum(1 for p in pairs.values() if p['points']), 'pairsWithAClause': sum(1 for p in pairs.values() if p['clauses']),
        'pairsReadable': readable, 'rowsOnAnsweredPairs': dict(rows_ans), 'rowsOnAllClauses': dict(rows_all), 'unresolvedWhy': dict(why),
        'G0a': {'failedRows': len(failed_rows), 'real': real, 'wilson': wilson(real, len(failed_rows))},
        'G0b': {'violatedAnsweredPairs': len(v), 'withFailedRow': caught, 'wilson': wilson(caught, len(v))},
        'failedRows': failed_rows, 'failedRowsOnPairsNotAnswered': detail,
        'violatedPairs': {f'{r} {o}': p for (r, o), p in pairs.items() if p['violated']},
    }
    out[subj] = res
    print(subj, json.dumps({k: v for k, v in res.items() if k not in ('failedRows', 'failedRowsOnPairsNotAnswered', 'violatedPairs')}))
    for f in failed_rows: print('   failed row', f)
    for f in detail: print('   failed row, pair not answered', f)
    vp = collections.Counter((p['points'] > 0, p['clauses'] > 0, tuple(sorted(set(p['outcomes'])))) for p in v)
    print('   violated answered pairs by (has point, has clause, outcomes):', dict(vp))
json.dump(out, open(f'{R}/g0/G0-data.json', 'w'), indent=1)
