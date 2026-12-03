"""Stage 0 of T-design-time-record.md: fit the triage on the six development handoffs.

Reads only the development handoffs. A point is one ranked question of the revision 2 sensor.
The target of a point is the count of confirmed sonnet violations of C2 on the latent obligations
that the two matchers (opus and haiku) each map it to. Prints, for each form of the triage, the
share of the confirmed violations that the short lists cover with one handoff held out in turn.
"""
import collections
import itertools
import json
import os
import sys

ROOT = os.path.expanduser('~/.local/share/remit-ds-r2')
S0 = f'{ROOT}/s0'
REPO = '/home/reedsalus/Documents/code/lvlup-sw/exarchos/.claude/worktrees/differential-settlement-r2-experiments-f79e90'
ITEMS = ['day-feed', 'event-popover', 'invoice-drawer', 'invoice-list', 'invite-dialog', 'member-table']
BUDGET = 6


def load():
    latent = json.load(open(f'{REPO}/reports/differential-settlement/checks-data.json'))['C1latent']
    sv = {(x['item'], x['ob']): x['sv'] for x in latent}
    matches = json.load(open(f'{S0}/matches.json'))
    labels = json.load(open(f'{S0}/labels.json')) if os.path.exists(f'{S0}/labels.json') else {}
    data = {}
    for item in ITEMS:
        key = {k['id']: k for k in json.load(open(f'{ROOT}/keys/{item}.key.json'))['key']}
        maps = {}
        for entry in matches:
            if entry['itemId'] != item:
                continue
            maps[entry['model']] = {int(m['rank'].lstrip('R')): set(m['audit']) for m in entry['r']['matches']}
        opus, haiku = maps['claude-opus-5-5'], maps['claude-haiku-5-5']
        points = []
        for q in json.load(open(f'{S0}/questions-{item}.json'))['questions']:
            both = opus.get(q['rank'], set()) & haiku.get(q['rank'], set())
            obs = {key[a]['obligationId'] for a in both if key[a]['stratum'] == 'latent'}
            points.append({
                'item': item, 'rank': q['rank'], 'row': q['cell']['row'], 'class': q['cell'].get('class'),
                'status': q['status'], 'example': (q.get('example') or {}).get('kind') or 'none',
                'readings': min(len(q['readings']), 3), 'surface': q['cell'].get('surface'),
                'label': labels.get(item, {}).get(str(q['rank']), 'none'),
                'obs': obs, 'target': sum(sv[(item, ob)] for ob in obs),
            })
        total = sum(v for (it, _), v in sv.items() if it == item)
        data[item] = {'points': points, 'total': total, 'sv': {ob: v for (it, ob), v in sv.items() if it == item}}
    return data


def table(train, feats, prior):
    """Mean target of each bucket, shrunk to the mean of all points with the weight `prior`."""
    every = [p['target'] for p in train]
    mean = sum(every) / len(every)
    sums = collections.defaultdict(lambda: [0.0, 0])
    for p in train:
        b = sums[tuple(p[f] for f in feats)]
        b[0] += p['target']
        b[1] += 1
    return {k: (s + prior * mean) / (n + prior) for k, (s, n) in sums.items()}, mean


def short_list(points, feats, tab, mean, decay, one_per_surface, budget=BUDGET):
    """Greedy order: the score of a bucket falls by `decay` for each point already taken from it."""
    left = sorted(points, key=lambda p: p['rank'])
    taken, counts, surfaces = [], collections.Counter(), set()
    while left and len(taken) < budget:
        def score(p):
            b = tuple(p[f] for f in feats)
            return tab.get(b, mean) * decay ** counts[b]
        best = max(left, key=lambda p: (score(p), -p['rank']))
        left.remove(best)
        if one_per_surface and best['surface'] in surfaces:
            continue
        taken.append(best)
        counts[tuple(best[f] for f in feats)] += 1
        surfaces.add(best['surface'])
    return taken


def covered(item, taken):
    obs = set().union(*[p['obs'] for p in taken]) if taken else set()
    return sum(item['sv'][ob] for ob in obs)


def loo(data, feats, prior, decay, one_per_surface, budget=BUDGET):
    got = 0
    for held in ITEMS:
        train = [p for it in ITEMS if it != held for p in data[it]['points']]
        tab, mean = table(train, feats, prior)
        got += covered(data[held], short_list(data[held]['points'], feats, tab, mean, decay, one_per_surface, budget))
    return got


def main():
    data = load()
    total = sum(d['total'] for d in data.values())
    npoints = sum(len(d['points']) for d in data.values())
    named = sum(sum(v for ob, v in d['sv'].items() if any(ob in p['obs'] for p in d['points'])) for d in data.values())
    print(f'points {npoints}, violations {total}, violations on an obligation that some point names {named} ({100 * named / total:.1f}%)')
    for item, d in data.items():
        print(f"  {item}: points {len(d['points'])}, violations {d['total']}, mapped points {sum(1 for p in d['points'] if p['obs'])}")
    fixed = sum(covered(d, sorted(d['points'], key=lambda p: p['rank'])[:BUDGET]) for d in data.values())
    fixed12 = sum(covered(d, sorted(d['points'], key=lambda p: p['rank'])[:12]) for d in data.values())
    print(f'fixed order of R2: first 6 cover {fixed} ({100 * fixed / total:.1f}%), first 12 cover {fixed12} ({100 * fixed12 / total:.1f}%)')
    feature_sets = [('row',), ('class',), ('row', 'class'), ('row', 'class', 'status'), ('row', 'class', 'example'), ('row', 'status'), ('class', 'status')]
    if os.path.exists(f'{S0}/labels.json'):
        feature_sets += [('label',), ('label', 'class'), ('row', 'label'), ('row', 'class', 'label')]
    rows = []
    for feats, prior, decay, one in itertools.product(feature_sets, (1, 5), (1.0, 0.7, 0.5), (False, True)):
        got = loo(data, feats, prior, decay, one)
        rows.append((got, feats, prior, decay, one))
    rows.sort(key=lambda r: -r[0])
    print(f'forms tried: {len(rows)}; gate needs {0.6 * total:.1f} of {total}')
    for got, feats, prior, decay, one in rows if '--all' in sys.argv else rows[:25]:
        print(f'  {got:3d} ({100 * got / total:5.1f}%)  feats={"+".join(feats):22} prior={prior} decay={decay} one_per_surface={one}')
    json.dump([{'covered': g, 'features': list(f), 'prior': p, 'decay': d, 'onePerSurface': o} for g, f, p, d, o in rows], open(f'{S0}/fit-forms.json', 'w'), indent=1)


if __name__ == '__main__':
    main()
