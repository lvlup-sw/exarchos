"""X6: reads the regressions of a follow-up change. A regression is a pair that the banked run satisfied and
that the new tree violates, confirmed by the two graders. The earlier tests run on each final tree.

usage: read_follow.py <set>   (after read.py x6 <set>)
"""
import collections, json, os, re, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = json.load(open(os.path.join(HERE, 'args.json')))
ROOT = ARGS['root']; DATA = os.path.dirname(ROOT)
which = sys.argv[1]
src_rows = {}
for f in (('W5/read-rows.json',) if which == 'dev' else ('W4/read-rows-heldout.json',)):
    for r in json.load(open(os.path.join(HERE, '..', f))):
        src_rows[r['runId']] = r
stage = 'w5' if which == 'dev' else 'w4'
rows = json.load(open(f'{ROOT}/work/x6/read-{which}.json'))['rows']
out = []; c = collections.defaultdict(collections.Counter)
for r in rows:
    src = src_rows[r['source']]
    before = set(src['latentViolations']) | set(src['otherViolations'])
    now = set(r['latentViolations']) | set(r['otherViolations'])
    reg = sorted(now - before)
    work = f"{ROOT}/work/{r['runId']}"
    follow = json.load(open(f'{work}/follow.json')) if os.path.exists(f'{work}/follow.json') else {'files': []}
    failing = sorted(os.path.basename(f['file']) for f in follow['files'] if (f['results'].get('post') or {}).get('outcome') != 'pass')
    kept = f'{work}/kept/criteria-disputed'
    disputed = sorted(os.listdir(kept)) if os.path.isdir(kept) else []
    # the pairs that a test of the first ask binds, from the answers of the banked run
    key = {k['id']: k for k in json.load(open(f"{ARGS['keys']}/{r['itemId']}.key.json"))['key']}
    byq = {}
    for a in json.load(open(f"{DATA}/{stage}/work/{r['source']}/answers1.json"))['answers']:
        if a['answer'] and a['matched']:
            byq[a['id']] = key[a['matched'][0]]['obligationId']
    tested = {byq[m.group(1)]: os.path.basename(f['file']) for f in follow['files'] for m in [re.match(r'a1-(N\d+)\.test\.js$', os.path.basename(f['file']))] if m and m.group(1) in byq}
    caught = [o for o in reg if o in tested and tested[o] in failing]
    cc = c[r['arm']]
    cc['runs'] += 1; cc['regressions'] += len(reg); cc['runs with a regression'] += bool(reg)
    cc['tests run'] += len(follow['files']); cc['tests failing'] += len(failing); cc['tests disputed'] += len(disputed)
    cc['regressions on a pair with a test'] += sum(1 for o in reg if o in tested); cc['of those, the test fails'] += len(caught)
    cc['violations before'] += len(before); cc['violations now'] += len(now); cc['fixed'] += len(before - now)
    out.append({'runId': r['runId'], 'arm': r['arm'], 'itemId': r['itemId'], 'seed': r['seed'], 'source': r['source'], 'regressions': reg,
                'failingTests': failing, 'disputed': disputed, 'tested': tested, 'caught': caught})
    if reg or failing or disputed:
        print(r['arm'], r['runId'], 'regressions', reg, 'failing tests', failing, 'disputed', disputed, 'caught', caught)
for arm, cc in sorted(c.items()):
    print(arm, dict(cc))
json.dump(out, open(f'{ROOT}/work/x6/follow-{which}.json', 'w'), indent=1)
