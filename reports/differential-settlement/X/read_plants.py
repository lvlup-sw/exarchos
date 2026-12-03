"""X8: reads each plant with no model. A plant is valid when the changed test fails before the change and on
the final tree of the banked run. The outcome is disputed, passes at settle, or fails at settle.

usage: read_plants.py <set>
"""
import json, os, shutil, subprocess, sys, tempfile, collections
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = json.load(open(os.path.join(HERE, 'args.json')))
REPO, ROOT = ARGS['repo'], ARGS['root']
DATA = os.path.dirname(ROOT)
which = sys.argv[1]
rows = []
for line in open(f'{ROOT}/work/x8/runs-{which}.jsonl'):
    run = json.loads(line)
    work = f"{ROOT}/work/{run['runId']}"
    row = {'runId': run['runId'], 'itemId': run['itemId'], 'seed': run['seed'], 'source': run['note']['source']}
    plant = json.load(open(f'{work}/plant.json')) if os.path.exists(f'{work}/plant.json') else None
    if not plant:
        rows.append({**row, 'plant': None}); continue
    name = os.path.basename(plant['file'])
    adm = {k['file']: k['class'] for k in json.load(open(f'{work}/admitted1.json'))['kept']}
    fin = json.load(open(f'{work}/final.json'))
    kept = {k['file']: k for k in fin['kept']}
    outcome = 'disputed' if name in fin.get('disputed', []) else ('passes' if kept.get(name, {}).get('post') == 'pass' else 'fails')
    others = [d for d in fin.get('disputed', []) if d != name]
    stage = 'w4' if ARGS['items'][run['itemId']]['set'] == 'heldout' else 'w5'
    src_tree = [json.loads(l)['dir'] for l in open(f'{DATA}/{stage}/runs.jsonl') if json.loads(l)['runId'] == row['source']][0]
    tmp = tempfile.mkdtemp()
    crit = f'{tmp}/criteria'
    os.makedirs(crit)
    for folder in ('criteria', 'criteria-disputed'):
        d = f'{work}/kept/{folder}'
        if os.path.isdir(d):
            for f in os.listdir(d):
                if f == name or not f.endswith('.test.js'):
                    src = f'{d}/{f}'
                    (shutil.copytree if os.path.isdir(src) else shutil.copy2)(src, f'{crit}/{f}')
    out = f'{tmp}/out.json'
    subprocess.run(['npm', 'run', '-s', 'eval:design-fidelity', '--', 'diverge', 'criteria-check', '--item', f"{run['family']}/{run['itemId']}",
                    '--variant', 'ambiguous', '--criteria', crit, '--out', out, '--tree', f'src={src_tree}', '--only', 'tree'], cwd=REPO, capture_output=True, text=True)
    on_src = None
    if os.path.exists(out):
        for f in json.load(open(out))['files']:
            if os.path.basename(f['file']) == name:
                on_src = (f['results'].get('src') or {}).get('outcome')
    valid = adm.get(name) == 'proven' and on_src == 'fail'
    total = len(adm)
    rows.append({**row, 'plant': name, 'decision': plant.get('decision'), 'was': str(plant.get('was'))[:160], 'now': str(plant.get('now'))[:160],
                 'beforeChange': adm.get(name), 'onSourceTree': on_src, 'valid': valid, 'outcome': outcome, 'otherTests': total - 1, 'otherDisputed': others})
    shutil.rmtree(tmp, ignore_errors=True)
json.dump(rows, open(f'{ROOT}/work/x8/plants-{which}.json', 'w'), indent=1)
c = collections.Counter()
for r in rows:
    c['runs'] += 1
    if not r.get('plant'): c['no plant file'] += 1; continue
    c['valid' if r['valid'] else 'not valid'] += 1
    if r['valid']: c[f"valid and {r['outcome']}"] += 1
    c['other tests'] += r['otherTests']; c['other tests disputed'] += len(r['otherDisputed'])
    print(r['runId'], r['plant'], 'before', r['beforeChange'], 'source', r['onSourceTree'], 'valid', r['valid'], r['outcome'], r['otherDisputed'])
print(dict(c))
