"""Glue of the arm A8: sorts each acceptance test by the outcomes that diverge criteria-check wrote.

admit1, before the build: a test that fails on the tree before the change is "proven", because it can fail.
A test that passes there is a "guard": it stays and the build keeps it green, and it proves nothing alone.
A test that gives a timeout is removed.
settle, on the final tree: a test of the repair is proven when it fails on the tree before the repair and
passes on the final tree. Each kept test gets its outcome on the final tree. A test that the agent moved to
criteria-disputed/ is "disputed". No model is in this path.
"""
import hashlib, json, os, shutil, sys

step, run_dir, work = sys.argv[1], sys.argv[2], sys.argv[3]
criteria = os.path.join(run_dir, 'criteria')
disputed_dir = os.path.join(run_dir, 'criteria-disputed')
os.makedirs(work, exist_ok=True)

def load(name):
    path = os.path.join(work, name)
    return json.load(open(path)) if os.path.exists(path) else None

def digest(name):
    path = os.path.join(criteria, name)
    return hashlib.sha256(open(path, 'rb').read()).hexdigest() if os.path.exists(path) else None

def reject(name, folder):
    os.makedirs(os.path.join(work, folder), exist_ok=True)
    src = os.path.join(criteria, name)
    if os.path.exists(src): shutil.move(src, os.path.join(work, folder, name))

check = load(f'{step}.json')
files = check['files'] if check else []
outcome = lambda f, target: (f['results'].get(target) or {}).get('outcome')

if step == 'admit1':
    kept, dropped = [], []
    for f in files:
        name = os.path.basename(f['file'])
        pre = outcome(f, 'pre')
        if pre in ('fail', 'pass'): kept.append({'file': name, 'class': 'proven' if pre == 'fail' else 'guard', 'sha256': digest(name)})
        else:
            dropped.append({'file': name, 'pre': pre}); reject(name, 'rejected1')
    json.dump({'kept': kept, 'rejected': dropped}, open(os.path.join(work, 'admitted1.json'), 'w'), indent=1)
    print(json.dumps({'admitted': sum(1 for k in kept if k['class'] == 'proven'), 'guards': sum(1 for k in kept if k['class'] == 'guard'), 'rejected': len(dropped), 'checked': check is not None}))
else:
    first = {e['file']: e for e in (load('admitted1.json') or {'kept': []})['kept']}
    kept, dropped = [], []
    seen = set()
    for f in files:
        name = os.path.basename(f['file'])
        seen.add(name)
        pre, post = outcome(f, 'pre'), outcome(f, 'post')
        if name in first:
            kept.append({'file': name, 'round': 1, 'class': first[name]['class'], 'post': post, 'edited': digest(name) != first[name]['sha256']})
        elif pre == 'fail' and post == 'pass':
            kept.append({'file': name, 'round': 2, 'class': 'proven', 'post': post, 'edited': False})
        elif post == 'pass' and (pre == 'pass' or pre is None):
            kept.append({'file': name, 'round': 2, 'class': 'guard' if pre == 'pass' else 'unproven', 'post': post, 'edited': False})
        else:
            dropped.append({'file': name, 'pre': pre, 'post': post}); reject(name, 'rejected2')
    disputed = sorted(os.listdir(disputed_dir)) if os.path.isdir(disputed_dir) else []
    missing = [name for name in first if name not in seen and name not in disputed]
    json.dump({'kept': kept, 'rejected': dropped, 'disputed': disputed, 'missing': missing}, open(os.path.join(work, 'final.json'), 'w'), indent=1)
    proven = [k for k in kept if k['class'] == 'proven']
    print(json.dumps({'admitted': len(proven), 'guards': sum(1 for k in kept if k['class'] != 'proven'), 'rejected': len(dropped), 'failing': sum(1 for k in kept if k['post'] != 'pass'), 'disputed': len(disputed), 'missing': len(missing), 'checked': check is not None}))
