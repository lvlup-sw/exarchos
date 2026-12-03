"""X5 replay: runs diverge criteria-attribute on the tree before the repair of each banked A8 run. No model.

usage: replay_attribute.py   (writes one JSON file for each run and a summary under work/x5-replay)
"""
import json, os, subprocess, sys
HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = json.load(open(os.path.join(HERE, 'args.json')))
REPO, ROOT, ITEMS = ARGS['repo'], ARGS['root'], ARGS['items']
DATA = os.path.dirname(ROOT)
out_dir = f'{ROOT}/work/x5-replay'
rows = []
for stage in ('w5', 'w4'):
    for line in open(f'{DATA}/{stage}/runs.jsonl'):
        run = json.loads(line)
        pre = f"{DATA}/{stage}/work/{run['runId']}/pre"
        if run['arm'] != 'A8' or not os.path.isdir(f'{pre}/criteria'):
            continue
        out = f"{out_dir}/{run['runId']}.json"
        if not os.path.exists(out):
            base = f"{REPO}/tests/evals/design-fidelity/corpus/{run['family']}/{run['itemId']}/base"
            done = subprocess.run(['npm', 'run', '-s', 'eval:design-fidelity', '--', 'diverge', 'criteria-attribute', '--base', base, '--tree', pre,
                                   '--criteria', f'{pre}/criteria', '--ci', run['ci'], '--out', out, '--text', out.replace('.json', '.md')],
                                  cwd=REPO, capture_output=True, text=True)
            line_out = [l for l in done.stdout.strip().splitlines() if l.startswith('{')]
            summary = json.loads(line_out[-1]) if line_out else {'error': done.stderr[-200:]}
            json.dump(summary, open(out.replace('.json', '.line.json'), 'w'))
        summary = json.load(open(out.replace('.json', '.line.json')))
        rows.append({'runId': run['runId'], 'itemId': run['itemId'], 'subject': run['subject'], 'set': ITEMS[run['itemId']]['set'], **summary})
        print(run['runId'], json.dumps(summary)[:160], flush=True)
json.dump(rows, open(f'{out_dir}/summary.json', 'w'), indent=1)
