"""Reads the runs of the arms A8 and A0q: confirmed violations, answered points, and the tests of A8.

usage: read.py <bank dir> <runs.jsonl> <work dir> <keys dir> <second grades json or "none"> [<finalized.jsonl>]
"""
import collections, glob, json, math, os, re, sys
REPO = '/home/reedsalus/Documents/code/lvlup-sw/exarchos/.claude/worktrees/differential-settlement-r2-experiments-f79e90'
bank, runs_file, work, keys, second_file = sys.argv[1:6]
fin_file = sys.argv[6] if len(sys.argv) > 6 else None

def wilson(k, n, z=1.959963984540054):
    if n == 0: return (0.0, 100.0)
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round(100 * (c - h) / d, 1), round(100 * (c + h) / d, 1))

runs = [json.loads(l) for l in open(runs_file) if l.strip()]
auto = {}
for l in open(f'{bank}/graded.jsonl'):
    g = json.loads(l)
    auto[g['rowId']] = {x['obligationId']: x['verdict'] for x in g['grades']}
second = None
if second_file != 'none':
    second = {x['rowId']: {f['id'] for f in x['flags'] if f['verdict'] == 'violated'} for x in json.load(open(second_file))}
tokens = {}
if fin_file:
    for l in open(fin_file):
        try: d = json.loads(l); tokens[d['runId']] = d.get('tokens')
        except Exception: pass

latent_of = {}
def latent(run):
    key = (run['family'], run['itemId'])
    if key not in latent_of:
        refs = json.load(open(f"{REPO}/tests/evals/design-fidelity/corpus/{run['family']}/{run['itemId']}/hidden/references.json"))
        v = [x for x in refs['variants'] if x['id'] == 'ambiguous'][0]
        latent_of[key] = set(v['blurred']) | set(v['removed'])
    return latent_of[key]

out = collections.defaultdict(lambda: collections.Counter())
rows = []
for run in runs:
    rid = run['runId']; arm = (run['arm'], run['subject'])
    if rid not in auto: out[arm]['not graded'] += 1; continue
    L = latent(run)
    key = {k['id']: k for k in json.load(open(f"{keys}/{run['itemId']}.key.json"))['key']}
    a_viol = {o for o, v in auto[rid].items() if v == 'violated'}
    conf = a_viol & second[rid] if second is not None and rid in second else None
    viol = conf if conf is not None else a_viol
    w = f'{work}/{rid}'
    answered = {}
    asked = 0
    for rnd in (1, 2):
        p = f'{w}/answers{rnd}.json'
        if not os.path.exists(p): continue
        for a in json.load(open(p))['answers']:
            asked += 1
            if a['answer'] is not None and a['matched']:
                ob = key[a['matched'][0]]['obligationId']
                answered.setdefault(ob, []).append(f'{rnd}:{a["id"]}')
    proven, guard = set(), set()
    fin = json.load(open(f'{w}/final.json')) if os.path.exists(f'{w}/final.json') else None
    if fin:
        byq = {}
        for ob, ids in answered.items():
            for x in ids: byq[x] = ob
        for k in fin['kept']:
            m = re.match(r'a(\d)-(N\d+)\.test\.js$', k['file'])
            if not m: out[arm]['tests with another name'] += 1; continue
            ob = byq.get(f'{m.group(1)}:{m.group(2)}')
            if ob is None: out[arm]['tests on a point with no answer'] += 1; continue
            if k['post'] != 'pass': out[arm]['kept tests that fail at settle'] += 1; continue
            (proven if k['class'] == 'proven' else guard).add(ob)
        out[arm]['disputed tests'] += len(fin.get('disputed', [])); out[arm]['missing tests'] += len(fin.get('missing', []))
        out[arm]['edited tests'] += sum(1 for k in fin['kept'] if k.get('edited'))
    c = out[arm]
    c['runs'] += 1; c['latent pairs'] += len(L); c['other pairs'] += len(set(auto[rid]) - L)
    c['latent violations'] += len(viol & L); c['other violations'] += len(viol - L)
    c['runs with a latent violation'] += 1 if viol & L else 0
    c['questions shown'] += asked
    ans_l = set(answered) & L
    c['answered latent pairs'] += len(ans_l); c['answered latent pairs with a violation'] += len(ans_l & viol)
    c['latent violations on a point with no answer'] += len((viol & L) - ans_l)
    c['answered pairs with a proven test'] += len(ans_l & proven); c['answered pairs with a guard only'] += len((ans_l & guard) - proven)
    c['pairs with a proven test and a violation'] += len(ans_l & proven & viol)
    c['automated only'] += len(a_viol & L) if conf is not None else 0
    c['undetermined automated grades on latent'] += sum(1 for o, v in auto[rid].items() if v == 'undetermined' and o in L)
    if tokens.get(rid): c['token runs'] += 1; c['tokens'] += tokens[rid]
    rows.append({'runId': rid, 'arm': run['arm'], 'subject': run['subject'], 'latentViolations': sorted(viol & L), 'otherViolations': sorted(viol - L), 'answered': sorted(ans_l), 'proven': sorted(ans_l & proven), 'asked': asked, 'tokens': tokens.get(rid)})

print('second grader:', 'yes' if second is not None else 'NO (automated grader only)')
for arm, c in sorted(out.items()):
    n = c['latent pairs']; k = c['latent violations']
    print(f"\n== {arm[0]} {arm[1]}: runs {c['runs']}")
    print(f"  latent violations {k} of {n} pairs = {100*k/max(n,1):.1f}% Wilson {wilson(k,n)}; runs with one {c['runs with a latent violation']}")
    print(f"  other violations {c['other violations']} of {c['other pairs']} pairs = {100*c['other violations']/max(c['other pairs'],1):.2f}%")
    print(f"  answered latent pairs {c['answered latent pairs']} ({100*c['answered latent pairs']/max(n,1):.0f}% of pairs); with a violation {c['answered latent pairs with a violation']}; violations with no answer {c['latent violations on a point with no answer']}")
    print(f"  questions shown for each run {c['questions shown']/max(c['runs'],1):.1f}; tokens for each run {c['tokens']/max(c['token runs'],1)/1e6:.2f} M")
    if arm[0] == 'A8':
        a = c['answered latent pairs']; p = c['answered pairs with a proven test']
        print(f"  answered pairs with a proven test {p} of {a} = {100*p/max(a,1):.0f}%; guard only {c['answered pairs with a guard only']}; proven and violated {c['pairs with a proven test and a violation']} of {p} Wilson {wilson(c['pairs with a proven test and a violation'], p)}")
    extra = {k: v for k, v in c.items() if k in ('tests with another name', 'tests on a point with no answer', 'kept tests that fail at settle', 'disputed tests', 'missing tests', 'edited tests', 'not graded', 'automated only', 'undetermined automated grades on latent') and v}
    if extra: print('  ', extra)
json.dump(rows, open(os.path.join(os.path.dirname(runs_file), 'read-rows.json'), 'w'), indent=1)
