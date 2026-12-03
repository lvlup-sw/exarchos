"""Tests over a domain for X9-pressure-record.md. It makes no model call.

usage:
  domain.py cases <dir>        makes <dir>/domain/cases.json from <dir>/domain/domain.json with remit testgen
  domain.py check <dir>        runs the test on <dir>/project, the tree before the change, and on <dir>/built when it exists
  domain.py x10-prepare        lists the cases of X10 and makes one directory for each writer
  domain.py x10-read           runs each test of X10 on its faulty tree and on its controls
  domain.py x9-prepare <set>   makes one directory for each target of X9, with the banked tree as built/
  domain.py x9-read <set> [<stage of the runs>]   runs each test on each final tree of X9, alone and against the banked tree

A test over a domain is a directory domain/ with binding.mjs and cases.json. NOTE.md holds one line about the domain.
"""
import collections, glob, json, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = json.load(open(os.path.join(HERE, 'args.json')))
REPO, ROOT, ITEMS = ARGS['repo'], ARGS['root'], ARGS['items']
DATA = os.path.dirname(ROOT)
REPORTS = os.path.dirname(HERE)
TESTGEN = ['node', '--import', f'{REPO}/node_modules/tsx/dist/loader.mjs', f'{REPO}/src/testgen/entry-cli.ts']
SKIP = 'The operator skips this question'


def last_json(text):
    for line in reversed(text.strip().splitlines()):
        try:
            return json.loads(line)
        except ValueError:
            continue
    return None


def make_cases(d):
    """Writes cases.json. With domain.json, remit testgen gives the cases: the stated ones, each limit, and random ones."""
    dom = f'{d}/domain/domain.json'
    out = f'{d}/domain/cases.json'
    if not os.path.exists(dom):
        if not os.path.exists(out):
            return {'status': 'error', 'message': 'no domain.json and no cases.json'}
        return {'status': 'ran', 'source': 'table', 'cases': len(json.load(open(out)))}
    spec = json.load(open(dom))
    request = {'contractVersion': 2, 'propertyRef': 'decision', 'assumptions': [], 'domain': spec['domain'],
               'cases': spec.get('cases') or [], 'reduction': {'maxAttempts': 0}, 'framework': 'node-test', 'frameworkVersion': '24.12.0',
               'target': {'path': 'domain/Decision.test.ts', 'bindingModule': 'domain/DecisionBinding.ts'}}
    if spec.get('generation'):
        request['generation'] = {'seed': 1, 'maxAttempts': 512, **spec['generation']}
    req = f'{d}/domain/request.testgen.json'
    json.dump(request, open(req, 'w'), indent=1)
    done = subprocess.run(TESTGEN + ['generate_property_tests', '--input', req, '--json'], capture_output=True, text=True, cwd=d)
    try:
        result = json.loads(done.stdout)
    except ValueError:
        return {'status': 'error', 'message': (done.stderr or done.stdout).strip()[-400:]}
    if not result.get('ok'):
        return {'status': 'error', 'message': json.dumps(result.get('errors') or result)[:400]}
    json.dump(result['fixture']['cases'], open(out, 'w'), indent=1)
    return {'status': 'ran', 'source': 'testgen', 'cases': len(result['fixture']['cases']), 'generation': result.get('generation')}


def run(domain_dir, tree):
    """Runs a test on one tree. The status is pass, fail, error, load or empty."""
    binding, cases = f'{domain_dir}/binding.mjs', f'{domain_dir}/cases.json'
    if not (os.path.exists(binding) and os.path.exists(cases)):
        return {'status': 'load', 'message': 'binding.mjs or cases.json is missing', 'rows': []}
    try:
        done = subprocess.run(['node', f'{HERE}/domain_run.mjs', binding, cases, tree], capture_output=True, text=True, cwd=tree, timeout=180)
    except subprocess.TimeoutExpired:
        return {'status': 'load', 'message': 'timeout', 'rows': []}
    out = last_json(done.stdout)
    if out is None:
        return {'status': 'load', 'message': (done.stderr or done.stdout).strip()[-300:], 'rows': []}
    if out.get('load'):
        return {'status': 'load', 'message': out['load'], 'rows': []}
    counts = collections.Counter(r['outcome'] for r in out['rows'])
    status = 'fail' if counts['fail'] else 'error' if counts['error'] else 'pass' if counts['pass'] else 'empty'
    return {'status': status, 'counts': dict(counts), 'rows': out['rows']}


def brief(result):
    first = next((r for r in result['rows'] if r['outcome'] in ('fail', 'error')), None)
    return {'status': result['status'], 'counts': result.get('counts'), 'message': result.get('message'),
            'first': {k: first.get(k) for k in ('input', 'outcome', 'observed', 'message')} if first else None}


def no_domain(d):
    note = f'{d}/domain/NOTE.md'
    return os.path.exists(note) and 'no domain' in open(note).read().lower() and not os.path.exists(f'{d}/domain/binding.mjs')


def check(d):
    """The admission: the test fails before the change. With built/, it also passes on the built tree."""
    if no_domain(d):
        return {'status': 'ran', 'verdict': 'no domain'}
    made = make_cases(d)
    if made['status'] != 'ran':
        return {'status': 'ran', 'verdict': 'refused', 'why': made['message']}
    before = run(f'{d}/domain', f'{d}/project')
    out = {'status': 'ran', 'cases': made['cases'], 'source': made['source'], 'before': brief(before)}
    if before['status'] == 'load':
        return {**out, 'verdict': 'refused', 'why': f"the binding does not load: {before.get('message')}"}
    if before['status'] not in ('fail', 'error'):
        return {**out, 'verdict': 'refused', 'why': 'the test does not fail on the project before the change'}
    if os.path.isdir(f'{d}/built'):
        after = run(f'{d}/domain', f'{d}/built')
        out['built'] = brief(after)
        if after['status'] != 'pass':
            return {**out, 'verdict': 'refused', 'why': 'the test does not pass on the built project'}
    return {**out, 'verdict': 'admitted'}


def sections(path):
    if not os.path.exists(path):
        return {}
    parts = re.split(r'^## (N\d+)\s*$', open(path).read(), flags=re.M)
    return {parts[i]: parts[i + 1].strip() for i in range(1, len(parts) - 1, 2)}


def decided_by(work, item, ob):
    """Returns the questions of a run that decide one obligation: (round, id)."""
    key = {k['id']: k['obligationId'] for k in json.load(open(f"{ARGS['keys']}/{item}.key.json"))['key']}
    out = []
    for rnd in (1, 2):
        path = f'{work}/answers{rnd}.json'
        if not os.path.exists(path):
            continue
        for a in json.load(open(path))['answers']:
            status = a.get('status') or ('answered' if a.get('answer') is not None else 'skipped')
            if status != 'skipped' and a.get('matched') and key.get(a['matched'][0]) == ob:
                out.append((rnd, a['id']))
    return out


def decision_text(work, texts, item, ob):
    """Returns the question and the answer of each decision of one obligation, with no id of the benchmark."""
    body = []
    for rnd, ident in decided_by(work, item, ob):
        section = sections(f"{texts}/{'ANSWERS.md' if rnd == 1 else 'ANSWERS-2.md'}").get(ident)
        if section and SKIP not in section:
            body.append(section)
    return '\n\n---\n\n'.join(body)


def project_before(item, tree, target):
    """Makes the tree before the change: the base of the handoff with the brief and the design of a run."""
    family = ITEMS[item]['family']
    shutil.rmtree(target, ignore_errors=True)
    shutil.copytree(f'{REPO}/tests/evals/design-fidelity/corpus/{family}/{item}/base', target)
    shutil.copy2(f'{tree}/BRIEF.md', f'{target}/BRIEF.md')
    shutil.copytree(f'{tree}/design', f'{target}/design', dirs_exist_ok=True)


def read_rows():
    rows = []
    for path in sorted(glob.glob(f'{REPORTS}/X*/read-*.json')):
        stage = os.path.basename(os.path.dirname(path))
        for row in json.load(open(path)).get('rows', []):
            rows.append({**row, 'stage': stage})
    return rows


def x10_prepare():
    rows = read_rows()
    faulty = []
    for row in rows:
        hits = set(row.get('proven') or []) & set(row['latentViolations'])
        if (row['stage'], row['arm'], row['subject'], row['itemId'], row['seed']) == ('X1', 'A9t', 'sonnet', 'file-shelf', 3):
            hits = set(row['latentViolations'])
        for ob in sorted(hits):
            faulty.append((row, ob))
    cases = []
    stage_dir = f'{ROOT}/work/x10'
    os.makedirs(stage_dir, exist_ok=True)
    taken = {row['runId'] for row, _ in faulty}
    for row, ob in faulty:
        run_id, item = row['runId'], row['itemId']
        tree = f'{ROOT}/runs/{run_id}'
        work = f'{ROOT}/work/{run_id}'
        if row.get('source'):
            src = f"{DATA}/w4/work/{row['source']}"
            text = decision_text(src, f'{src}/pre', item, ob)
        else:
            text = decision_text(work, f'{work}/kept', item, ob)
        controls = sorted({r['runId'] for r in rows if r['itemId'] == item and r['runId'] not in taken
                           and ob not in r['latentViolations'] and ob not in (r.get('automatedOnly') or [])
                           and os.path.isdir(f"{ROOT}/runs/{r['runId']}/src")})[:5]
        case_id = f'{run_id}.{ob}'
        d = f'{stage_dir}/{case_id}'
        if not os.path.isdir(f'{d}/domain'):
            shutil.rmtree(d, ignore_errors=True)
            os.makedirs(d)
            project_before(item, tree, f'{d}/project')
            open(f'{d}/DECISION.md', 'w').write(f'# One decision of the person who wrote the design\n\n{text}\n')
        cases.append({'id': case_id, 'dir': d, 'runId': run_id, 'itemId': item, 'obligation': ob, 'stage': row['stage'], 'arm': row['arm'],
                      'tree': tree, 'controls': controls, 'hasDecision': bool(text.strip())})
    json.dump(cases, open(f'{stage_dir}/cases.json', 'w'), indent=1)
    print(json.dumps({'status': 'ran', 'cases': len(cases), 'points': len({(c['itemId'], c['obligation']) for c in cases}),
                      'noDecision': [c['id'] for c in cases if not c['hasDecision']], 'controls': sum(len(c['controls']) for c in cases)}))


def x10_read():
    stage_dir = f'{ROOT}/work/x10'
    out = []
    for case in json.load(open(f'{stage_dir}/cases.json')):
        d = case['dir']
        admitted = check(d)
        row = {**{k: case[k] for k in ('id', 'runId', 'itemId', 'obligation', 'stage', 'arm')}, 'admission': admitted}
        note = f'{d}/domain/NOTE.md'
        row['note'] = open(note).read().strip()[:400] if os.path.exists(note) else None
        if admitted.get('verdict') == 'admitted':
            row['faulty'] = brief(run(f'{d}/domain', case['tree']))
            row['controls'] = {c: brief(run(f'{d}/domain', f'{ROOT}/runs/{c}')) for c in case['controls']}
        out.append(row)
    json.dump(out, open(f'{stage_dir}/read.json', 'w'), indent=1)
    verdicts = collections.Counter(r['admission'].get('verdict') for r in out)
    caught = [r['id'] for r in out if (r.get('faulty') or {}).get('status') == 'fail']
    controls = [(r['id'], c, v['status']) for r in out for c, v in (r.get('controls') or {}).items()]
    print(json.dumps({'status': 'ran', 'verdicts': dict(verdicts), 'caught': caught,
                      'faulty': {r['id']: (r.get('faulty') or {}).get('status') for r in out},
                      'controls': dict(collections.Counter(s for _, _, s in controls))}))


def x9_prepare(which):
    """Makes one directory for each target of X9: the tree before the change, the banked tree and the decision."""
    stage_dir = f'{ROOT}/work/x9'
    requests = json.load(open(f'{stage_dir}/requests-{which}.json'))
    out = []
    for name, request in requests.items():
        source = f'{stage_dir}/targets/{name}'
        d = f'{stage_dir}/domain/{name}'
        if not os.path.isdir(f'{d}/project'):
            shutil.rmtree(d, ignore_errors=True)
            os.makedirs(d)
            project_before(request['itemId'], f'{source}/tree', f'{d}/project')
            shutil.copytree(f'{source}/tree', f'{d}/built')
            listed = open(f'{source}/ELIGIBLE.md').read()
            parts = re.split(r'^## (N\d+)\s*$', listed, flags=re.M)
            body = {parts[i]: parts[i + 1] for i in range(1, len(parts) - 1, 2)}[request['decision']]
            body = '\n'.join(line for line in body.strip().splitlines() if not line.startswith('Test: ')).strip()
            open(f'{d}/DECISION.md', 'w').write(f'# One decision of the person who wrote the design\n\n{body}\n')
        out.append({'id': name, 'dir': d, 'built': True})
    json.dump(out, open(f'{stage_dir}/domain-{which}.json', 'w'), indent=1)
    print(json.dumps({'status': 'ran', 'targets': len(out), 'cases': out}))


def x9_read(which, runs_stage='x9'):
    """Runs the test of each target on each final tree: with its predicate, and against the banked tree."""
    stage_dir = f'{ROOT}/work/x9'
    runs = [json.loads(l) for l in open(f'{ROOT}/work/{runs_stage}/runs-{which}.jsonl') if l.strip()]
    out, admitted = [], {}
    for one in json.load(open(f'{stage_dir}/domain-{which}.json')):
        verdict = check(one['dir'])
        admitted[one['id']] = verdict
    for run_row in runs:
        name = f"{run_row['itemId']}.s{run_row['seed']}"
        verdict = admitted.get(name)
        row = {'runId': run_row['runId'], 'arm': run_row['arm'], 'target': name, 'verdict': (verdict or {}).get('verdict')}
        out.append(row)
        tree = f"{ROOT}/runs/{run_row['runId']}"
        if row['verdict'] != 'admitted' or not os.path.isdir(f'{tree}/src'):
            continue
        d = f'{stage_dir}/domain/{name}'
        new, old = run(f'{d}/domain', tree), run(f'{d}/domain', f'{d}/built')
        row['predicate'] = brief(new)
        valid = [(a, b) for a, b in zip(new['rows'], old['rows']) if b['outcome'] != 'invalid']
        differ = [a for a, b in valid if a['outcome'] == 'error' or json.dumps(a.get('observed'), sort_keys=True) != json.dumps(b.get('observed'), sort_keys=True)]
        row['cases'] = len(valid)
        row['differ'] = len(differ) if new['status'] != 'load' else None
        row['firstDifference'] = {k: differ[0].get(k) for k in ('input', 'observed', 'message')} if differ else None
    json.dump({'admission': admitted, 'rows': out}, open(f'{stage_dir}/domain-read-{which}.json', 'w'), indent=1)
    verdicts = collections.Counter(v.get('verdict') for v in admitted.values())
    print(json.dumps({'status': 'ran', 'verdicts': dict(verdicts), 'runs': len(out),
                      'predicate': dict(collections.Counter((r.get('predicate') or {}).get('status') for r in out)),
                      'differ': sum(1 for r in out if r.get('differ'))}))


def main():
    command = sys.argv[1]
    if command == 'cases':
        print(json.dumps(make_cases(sys.argv[2])))
    elif command == 'check':
        print(json.dumps(check(sys.argv[2])))
    elif command == 'x10-prepare':
        x10_prepare()
    elif command == 'x10-read':
        x10_read()
    elif command == 'x9-prepare':
        x9_prepare(sys.argv[2])
    elif command == 'x9-read':
        x9_read(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 'x9')
    else:
        raise SystemExit(f'unknown command {command}')


if __name__ == '__main__':
    main()
