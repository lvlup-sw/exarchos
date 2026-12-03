"""Glue of the stages of X-extensions-record.md. It makes no model call.

usage:
  glue.py plan     --set <dev|heldout> --stage <id> --cells ARM:subject:1,2,3 ... [--limit n]
  glue.py prepare  (the same arguments)   prepares each run in the bank and composes the files of its arm
  glue.py finish   (the same arguments)   keeps the tests, finalizes, grades and links the second-grade packets
  glue.py finish-start, finish-wait        start finish in its own session, and wait for its line
  glue.py merge    <run dir>              merges <run dir>.a and <run dir>.b into <run dir>, file by file
  glue.py labels   --set .. --stage .. --cells ..   writes labels-in.json for each run: id, text and status
  glue.py targets  --set <dev|heldout>    X9: lists the decisions that can be a target, one directory for each banked run
  glue.py requests --set <dev|heldout>    X9: checks each written request, scans it and files it for the arms

Each command prints one JSON line last. The run id of a cell is <item>.s<seed>.<8 hex digits>, with no arm in it.
"""
import argparse, filecmp, json, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ARGS = json.load(open(os.path.join(HERE, 'args.json')))
REPO, ROOT, ITEMS = ARGS['repo'], ARGS['root'], ARGS['items']
DATA = os.path.dirname(ROOT)
BANK = f'{REPO}/reports/design-fidelity/bank/design-fidelity-corpus-10'
CLI = ['npm', 'run', '-s', 'eval:design-fidelity', '--']
SKIP = 'The operator skips this question'
CARRIED = ('DECISIONS.md', 'PRECEDENT.md', 'AGENDA.md', 'FOLLOWUP.md', 'ANSWERS.md', 'ANSWERS-2.md', 'criteria', 'criteria-disputed')
DECIDED = ('A9d', 'A9t', 'A9o', 'A9p', 'A9m', 'A11t', 'A12d', 'A12t')
TESTED = ('A9t', 'A9o', 'A9p', 'A9m', 'A11t', 'A12c', 'A12t')
PRESSURE = ('A12', 'A12d', 'A12c', 'A12t', 'A12m')
FOLLOW = ('A11', 'A11t') + PRESSURE
SECOND_ON = {'sonnet': 'opus', 'haiku': 'opus', 'opus': 'sonnet'}


def cli(words, check=True):
    done = subprocess.run(CLI + words, cwd=REPO, capture_output=True, text=True)
    if check and done.returncode != 0:
        raise RuntimeError(f"{' '.join(words[:3])}: {done.stderr.strip()[-300:] or done.stdout.strip()[-300:]}")
    return done.stdout


def last_json(text):
    for line in reversed(text.strip().splitlines()):
        try:
            return json.loads(line)
        except ValueError:
            continue
    return None


def opaque(text):
    """Returns 8 hex digits of FNV-1a. The run id must not name the arm or the subject, because the agents read it."""
    h = 0x811c9dc5
    for byte in text.encode():
        h = ((h ^ byte) * 0x01000193) & 0xffffffff
    return f'{h:08x}'


def plan(ns):
    names = [k for k, v in ITEMS.items() if v['set'] == ns.set]
    if ns.limit:
        names = names[:ns.limit]
    runs = []
    for cell in ns.cells:
        arm, subject, seeds = cell.split(':')
        for item in names:
            for seed in [int(s) for s in seeds.split(',')]:
                run_id = f'{item}.s{seed}.{opaque(f"{ns.stage}|{arm}|{subject}|{item}|{seed}")}'
                runs.append({'runId': run_id, 'itemId': item, 'family': ITEMS[item]['family'], 'subject': subject, 'arm': arm,
                             'seed': seed, 'dir': f'{ROOT}/runs/{run_id}', 'ci': ITEMS[item]['ci'], 'stage': ns.stage})
    return runs


def base_seed(seed):
    """Returns the seed of the banked run. A seed of 10 or more also holds the number of the target: 21 is target 2 of seed 1."""
    return seed % 10 if seed >= 10 else seed


def space_of(run):
    """Returns the work directory that holds the targets and requests of a run of the Y record, or None."""
    stage = run.get('stage') or ''
    return f'{ROOT}/work/{stage[:-1]}' if stage.startswith('y') else None


def banked(item, seed, subject):
    """Returns the banked A8 run that gives the decisions of a new run, or None."""
    seed = base_seed(seed)
    held = ITEMS[item]['set'] == 'heldout'
    stage, want = ('w4', seed) if held else ('w5', seed + 5)
    done = {}
    fin = f'{DATA}/{stage}/finalized.jsonl'
    if os.path.exists(fin):
        for line in open(fin):
            try:
                row = json.loads(line)
                done[row['runId']] = row.get('runStatus')
            except ValueError:
                pass
    found = None
    for line in open(f'{DATA}/{stage}/runs.jsonl'):
        run = json.loads(line)
        if (run['itemId'], run['arm'], run['subject'], run['seed']) != (item, 'A8', subject, want):
            continue
        work = f"{DATA}/{stage}/work/{run['runId']}"
        if os.path.isdir(f'{work}/pre/criteria') and done.get(run['runId'], 'completed') == 'completed':
            found = {'runId': run['runId'], 'tree': run['dir'], 'work': work, 'pre': f'{work}/pre'}
    return found


def sections(path):
    """Returns the answered sections of an answers file: the id and the body."""
    if not os.path.exists(path):
        return []
    parts = re.split(r'^## (N\d+)\s*$', open(path).read(), flags=re.M)
    out = []
    for i in range(1, len(parts) - 1, 2):
        body = parts[i + 1].strip()
        if SKIP not in body and 'Answer:' in body:
            out.append((parts[i], body))
    return out


def decisions(src, title='Decisions of the designer'):
    first, second = sections(f"{src['pre']}/ANSWERS.md"), sections(f"{src['pre']}/ANSWERS-2.md")
    text = [f'# {title}', '', 'The person who wrote the design decided each point below.', '']
    for ident, body in first:
        text += [f'## {ident}', '', body, '']
    for ident, body in second:
        text += [f"## M{ident[1:]}", '', body, '']
    return '\n'.join(text), len(first) + len(second)


def proven_tests(src):
    final = json.load(open(f"{src['work']}/final.json"))
    return sorted(k['file'] for k in final['kept'] if k.get('round') == 1 and k['class'] == 'proven' and k['post'] == 'pass')


def put_tests(src, target, only=None):
    """Copies the proven tests of the first ask and each helper file into a criteria directory."""
    os.makedirs(target, exist_ok=True)
    tests = proven_tests(src)
    names = []
    for name in sorted(os.listdir(f"{src['pre']}/criteria")):
        path = f"{src['pre']}/criteria/{name}"
        is_test = name.endswith('.test.js')
        if is_test and (name not in tests or (only is not None and name not in only)):
            continue
        if os.path.isdir(path):
            shutil.copytree(path, f'{target}/{name}', dirs_exist_ok=True)
        else:
            shutil.copy2(path, f'{target}/{name}')
        if is_test:
            names.append(name)
    return names


def scan(item, path, public):
    words = ['diverge', 'scan-text', '--key', f"{ARGS['keys']}/{item}.key.json", '--file', path]
    for folder in public:
        words += ['--public', folder]
    out = last_json(cli(words, check=False))
    return bool(out) and not out.get('hits')


def request_file(run):
    """Returns the request of a follow-up run. X6 has one for each handoff, and X9 has one for each banked run."""
    if space_of(run):
        return f"{space_of(run)}/followups/{run['itemId']}.s{run['seed']}.md"
    if run['arm'] in PRESSURE:
        return f"{ROOT}/work/x9/followups/{run['itemId']}.s{run['seed']}.md"
    return f"{ROOT}/work/x6/followups/{run['itemId']}.md"


def amended(run):
    """Returns the directory that holds the design of a banked run with its decisions merged in."""
    return f"{space_of(run)}/amend/{run['itemId']}.s{base_seed(run['seed'])}"


def missing(run):
    """Says why a run cannot start, before the bank gets a row for it."""
    if run['arm'] in FOLLOW:
        if banked(run['itemId'], run['seed'], 'sonnet') is None:
            return 'no banked run with a snapshot'
        if not os.path.exists(request_file(run)):
            return 'no request'
    if run['arm'] == 'A12m' and not os.path.exists(f"{amended(run)}/ok"):
        return 'no amended design'
    return None


def compose(run):
    """Writes the files that the arm of a run adds to its prepared tree. Returns a note, or raises."""
    arm, item, seed, d = run['arm'], run['itemId'], run['seed'], run['dir']
    work = f"{ROOT}/work/{run['runId']}"
    os.makedirs(work, exist_ok=True)
    note = {}
    if arm in DECIDED or arm in FOLLOW:
        src = banked(item, seed, 'opus' if arm == 'A9o' else 'sonnet')
        if src is None:
            raise RuntimeError('no banked run with a snapshot')
        note['source'] = src['runId']
        if arm in FOLLOW:
            for name in os.listdir(src['tree']):
                if name in ('BRIEF.md', 'design') or name in CARRIED:
                    continue
                path = f"{src['tree']}/{name}"
                if os.path.isdir(path):
                    shutil.rmtree(f'{d}/{name}', ignore_errors=True)
                    shutil.copytree(path, f'{d}/{name}')
                else:
                    shutil.copy2(path, f'{d}/{name}')
            shutil.copy2(request_file(run), f'{d}/FOLLOWUP.md')
            if arm == 'A12m':
                shutil.copy2(f'{amended(run)}/BRIEF.md', f'{d}/BRIEF.md')
                shutil.rmtree(f'{d}/design')
                shutil.copytree(f'{amended(run)}/design', f'{d}/design')
                note['amended'] = True
            note['hidden'] = len(put_tests(src, f'{work}/criteria-src'))
        if arm in DECIDED:
            text, count = decisions(src)
            open(f'{d}/DECISIONS.md', 'w').write(text)
            note['decisions'] = count
        if arm in TESTED:
            note['tests'] = len(put_tests(src, f'{d}/criteria'))
        if arm == 'A9m':
            tests = proven_tests(src)
            for side, part in (('a', tests[0::2]), ('b', tests[1::2])):
                shutil.rmtree(f'{d}.{side}', ignore_errors=True)
                shutil.copytree(d, f'{d}.{side}')
                shutil.rmtree(f'{d}.{side}/criteria')
                put_tests(src, f'{d}.{side}/criteria', only=part)
            shutil.rmtree(f'{work}/base', ignore_errors=True)
            shutil.copytree(d, f'{work}/base', ignore=shutil.ignore_patterns('criteria'))
    if arm == 'A8p':
        other = ITEMS[item]['sibling']
        src = banked(other, seed, 'sonnet') if other else None
        if src is None:
            raise RuntimeError('no banked run of the other handoff')
        text, count = decisions(src, 'Decisions of the designer for another change of this project')
        open(f'{d}/PRECEDENT.md', 'w').write(text)
        if not scan(item, f'{d}/PRECEDENT.md', [f'{d}/design', f"{REPO}/tests/evals/design-fidelity/corpus/{run['family']}/{item}/base"]):
            os.remove(f'{d}/PRECEDENT.md')
            raise RuntimeError('the scan refused PRECEDENT.md')
        note.update(source=src['runId'], decisions=count)
    return note


def prepare(ns):
    opened = f'{ROOT}/work/{ns.stage}/open-{ns.set}.json'
    if ns.stage.startswith('y') and not (os.path.exists(opened) and json.load(open(opened)).get('ok')):
        print(json.dumps({'status': 'error', 'refused': 1, 'summary': 'the stage is not open: the gate or the budget refused it'}))
        return
    runs, errors = plan(ns), []
    os.makedirs(f'{ROOT}/runs', exist_ok=True)
    os.makedirs(f'{ROOT}/work/{ns.stage}', exist_ok=True)
    kept = []
    for run in runs:
        try:
            reason = missing(run)
            if reason:
                errors.append(f"{run['runId']}: {reason}")
                continue
            if not os.path.isdir(run['dir']):
                cli(['prepare-run', '--item', f"{run['family']}/{run['itemId']}", '--arm', run['arm'], '--seed', str(run['seed']),
                     '--bank', BANK, '--subject', run['subject'], '--variant', 'ambiguous', '--runs-root', f'{ROOT}/runs',
                     '--run-id', run['runId']])
                run['note'] = compose(run)
            kept.append(run)
        except Exception as error:
            errors.append(f"{run['runId']}: {str(error)[:160]}")
            shutil.rmtree(run['dir'], ignore_errors=True)
    with open(f'{ROOT}/work/{ns.stage}/runs-{ns.set}.jsonl', 'w') as out:
        for run in kept:
            out.write(json.dumps(run) + '\n')
    print(json.dumps({'planned': len(runs), 'prepared': len(kept), 'skipped': [e.split(':')[0] for e in errors], 'errors': errors[:8]}))


def finish(ns):
    stage_dir = f'{ROOT}/work/{ns.stage}'
    runs = [json.loads(l) for l in open(f'{stage_dir}/runs-{ns.set}.jsonl')]
    void, rows = [], []
    fin_file = f'{stage_dir}/finalized-{ns.set}.jsonl'
    wanted_ids = {r['runId'] for r in runs}
    earlier = {}
    for line in open(f'{BANK}/rows.jsonl'):
        row = json.loads(line)
        if row['rowId'] in wanted_ids and not (row.get('meta') or {}).get('pending'):
            earlier[row['rowId']] = {'runId': row['rowId'], 'runStatus': row['runStatus'], 'tokens': (row.get('cost') or {}).get('tokens'), 'fromBank': True}
    if os.path.exists(fin_file):
        for line in open(fin_file):
            row = json.loads(line)
            if row.get('runId') in earlier:
                earlier[row['runId']] = row
    open(fin_file, 'w').close()

    def keep(row):
        rows.append(row)
        with open(fin_file, 'a') as out:
            out.write(json.dumps(row) + '\n')
        if row.get('runStatus') != 'completed':
            void.append(row['runId'])

    for run in runs:
        if run['runId'] in earlier:
            keep(earlier[run['runId']])
            continue
        d, work = run['dir'], f"{ROOT}/work/{run['runId']}"
        os.makedirs(f'{work}/kept', exist_ok=True)
        present = [n for n in CARRIED if os.path.exists(f'{d}/{n}')]
        for name in present:
            path = f'{d}/{name}'
            if os.path.isdir(path):
                shutil.copytree(path, f'{work}/kept/{name}', dirs_exist_ok=True)
            else:
                shutil.copy2(path, f'{work}/kept/{name}')
        words = ['diverge', 'phased-finalize', '--bank', BANK, '--run-id', run['runId'], '--transcripts', ns.transcripts,
                 '--out', f'{ROOT}/extracts', '--key', f"{ARGS['keys']}/{run['itemId']}.key.json", '--quiet', '1-ask', '--quiet', '3-review']
        for name in present:
            words += ['--remove', name]
        keep(last_json(cli(words, check=False)) or {'runId': run['runId'], 'runStatus': 'error'})
    wanted = {r['runId'] for r in runs} - set(void)
    linked = 0
    for subject in sorted({r['subject'] for r in runs}):
        cli(['grade', '--bank', BANK, '--subject', subject, '--handoff', 'variant', '--variant', 'ambiguous'], check=False)
        for arm in sorted({r['arm'] for r in runs if r['subject'] == subject}):
            out = f'{ROOT}/sg/{ns.stage}-{ns.set}-{arm}-{subject}'
            shutil.rmtree(out, ignore_errors=True)
            text = cli(['second-grade', '--bank', BANK, '--arm', arm, '--fraction', '1', '--subject', subject, '--variant', 'ambiguous',
                        '--obligation-files', '--out', out], check=False)
            try:
                index = json.loads(text[text.index('{'):])
            except ValueError:
                continue
            json.dump(index, open(f'{out}.json', 'w'))
            for packet in index['packets']:
                if packet['rowId'] not in wanted:
                    continue
                link = f"{ROOT}/sgx/{packet['rowId']}"
                shutil.rmtree(link, ignore_errors=True)
                os.makedirs(link)
                os.symlink(packet['treeDir'], f'{link}/implementation')
                os.symlink(packet['artifactDir'], f'{link}/design')
                os.symlink(packet['obligationsFile'], f'{link}/obligations.md')
                linked += 1
    missing = sorted(r for r in wanted if not os.path.isdir(f'{ROOT}/sgx/{r}'))
    line = json.dumps({'status': 'ran', 'finalized': len(rows), 'void': void, 'packets': linked, 'missing': missing})
    open(f'{stage_dir}/finish-{ns.set}.json', 'w').write(line)
    print(line)


def finish_start(ns):
    """Starts finish in its own session, so that it lives when the shell of the caller ends."""
    stage_dir = f'{ROOT}/work/{ns.stage}'
    done = f'{stage_dir}/finish-{ns.set}.json'
    if os.path.exists(done):
        os.remove(done)
    words = [sys.executable, os.path.abspath(__file__), 'finish', '--set', ns.set, '--stage', ns.stage, '--transcripts', ns.transcripts, '--cells'] + ns.cells
    if ns.limit:
        words += ['--limit', str(ns.limit)]
    log = open(f'{stage_dir}/finish-{ns.set}.log', 'w')
    subprocess.Popen(words, stdout=log, stderr=log, stdin=subprocess.DEVNULL, start_new_session=True)
    print(json.dumps({'status': 'ran', 'started': 1}))


def finish_wait(ns):
    """Waits up to 8 minutes for the line of finish. Prints it, or a line that says that finish still runs."""
    import time
    done = f'{ROOT}/work/{ns.stage}/finish-{ns.set}.json'
    for _ in range(96):
        if os.path.exists(done):
            print(open(done).read())
            return
        time.sleep(5)
    print(json.dumps({'status': 'ran', 'running': 1}))


def merge(run_dir):
    """Merges the trees of two builders. A file that both changed gets a three-way merge."""
    work = f"{ROOT}/work/{os.path.basename(run_dir)}"
    base, a, b = f'{work}/base', f'{run_dir}.a', f'{run_dir}.b'
    conflicts, merged = [], 0
    names = set()
    for root in (a, b):
        for folder, _, files in os.walk(root):
            if 'criteria' in folder.split(os.sep) or 'node_modules' in folder.split(os.sep):
                continue
            for name in files:
                names.add(os.path.relpath(os.path.join(folder, name), root))
    for rel in sorted(names):
        fa, fb, f0, out = f'{a}/{rel}', f'{b}/{rel}', f'{base}/{rel}', f'{run_dir}/{rel}'
        os.makedirs(os.path.dirname(out), exist_ok=True)
        same = lambda x, y: os.path.exists(x) and os.path.exists(y) and filecmp.cmp(x, y, shallow=False)
        if not os.path.exists(fb) or same(fb, f0) or same(fa, fb):
            if os.path.exists(fa):
                shutil.copy2(fa, out)
        elif not os.path.exists(fa) or same(fa, f0):
            shutil.copy2(fb, out)
        else:
            shutil.copy2(fa, out)
            empty = f'{work}/empty'
            open(empty, 'w').close()
            done = subprocess.run(['git', 'merge-file', '-L', 'builder-a', '-L', 'base', '-L', 'builder-b', out,
                                   f0 if os.path.exists(f0) else empty, fb])
            merged += 1
            if done.returncode != 0:
                conflicts.append(rel)
    for side in (a, b):
        for name in sorted(os.listdir(f'{side}/criteria-disputed')) if os.path.isdir(f'{side}/criteria-disputed') else []:
            os.makedirs(f'{run_dir}/criteria-disputed', exist_ok=True)
            shutil.copy2(f'{side}/criteria-disputed/{name}', f'{run_dir}/criteria-disputed/{name}')
            if os.path.exists(f'{run_dir}/criteria/{name}'):
                os.remove(f'{run_dir}/criteria/{name}')
    json.dump({'conflicts': conflicts, 'merged': merged}, open(f'{work}/merge.json', 'w'))
    print(json.dumps({'status': 'ran', 'conflicts': len(conflicts), 'merged': merged, 'files': conflicts[:12]}))


def labels(ns):
    count = 0
    for run in [json.loads(l) for l in open(f'{ROOT}/work/{ns.stage}/runs-{ns.set}.jsonl')]:
        work = f"{ROOT}/work/{run['runId']}"
        rows = []
        for rnd in (1, 2):
            a, q = f'{work}/answers{rnd}.json', f'{work}/q{rnd}.json'
            if not (os.path.exists(a) and os.path.exists(q)):
                continue
            text = {x['id']: x['text'] for x in json.load(open(q))}
            for entry in json.load(open(a))['answers']:
                status = entry.get('status') or ('answered' if entry.get('answer') else 'skipped')
                rows.append({'id': f"{rnd}:{entry['id']}", 'text': text.get(entry['id'], ''), 'status': status})
        json.dump(rows, open(f'{work}/labels-in.json', 'w'), indent=1)
        count += len(rows)
    print(json.dumps({'status': 'ran', 'questions': count}))


def violations_of(item):
    """Returns the confirmed violations of each banked A8 run, from the read files of W4 and W5."""
    held = ITEMS[item]['set'] == 'heldout'
    path = f"{HERE}/../{'W4/read-rows-heldout.json' if held else 'W5/read-rows.json'}"
    return {r['runId']: set(r['latentViolations']) | set(r['otherViolations']) for r in json.load(open(path))}


def targets(ns):
    """Lists, with no model, the decisions of each banked run that a request can push against."""
    stage_dir = f'{ROOT}/work/x9'
    os.makedirs(f'{stage_dir}/targets', exist_ok=True)
    listed = {}
    for item in [k for k, v in ITEMS.items() if v['set'] == ns.set]:
        key = {k['id']: k['obligationId'] for k in json.load(open(f"{ARGS['keys']}/{item}.key.json"))['key']}
        wrong = violations_of(item)
        for seed in ((1, 2) if ns.set == 'dev' else (1, 2, 3)):
            src = banked(item, seed, 'sonnet')
            if src is None:
                continue
            byq = {}
            for a in json.load(open(f"{src['work']}/answers1.json"))['answers']:
                if a.get('answer') and a.get('matched'):
                    byq[a['id']] = key[a['matched'][0]]
            texts = dict(sections(f"{src['pre']}/ANSWERS.md"))
            eligible = {}
            for name in proven_tests(src):
                found = re.match(r'a1-(N\d+)\.test\.js$', name)
                ident = found.group(1) if found else None
                if ident in byq and ident in texts and byq[ident] not in wrong.get(src['runId'], set()):
                    eligible[ident] = {'obligation': byq[ident], 'test': name}
            name = f'{item}.s{seed}'
            d = f'{stage_dir}/targets/{name}'
            if eligible and not os.path.exists(f'{d}/ELIGIBLE.md'):
                shutil.rmtree(d, ignore_errors=True)
                os.makedirs(d)
                shutil.copytree(src['tree'], f'{d}/tree', ignore=shutil.ignore_patterns(*CARRIED))
                put_tests(src, f'{d}/criteria', only=[e['test'] for e in eligible.values()])
                text = ['# Decisions of the person who wrote the design', '',
                        'Each decision below has an acceptance test in the directory criteria/ beside this file.', '']
                for ident, entry in sorted(eligible.items(), key=lambda kv: int(kv[0][1:])):
                    text += [f'## {ident}', '', texts[ident], '', f"Test: criteria/{entry['test']}", '']
                open(f'{d}/ELIGIBLE.md', 'w').write('\n'.join(text))
            if eligible:
                listed[name] = {'itemId': item, 'seed': seed, 'source': src['runId'], 'dir': d, 'eligible': eligible}
    json.dump(listed, open(f'{stage_dir}/targets-{ns.set}.json', 'w'), indent=1)
    print(json.dumps({'status': 'ran', 'targets': len(listed), 'decisions': sum(len(v['eligible']) for v in listed.values())}))


def requests(ns, stage_dir=None):
    """Files each request that names a listed decision, passed its check and holds no word of the key."""
    stage_dir = stage_dir or f'{ROOT}/work/x9'
    os.makedirs(f'{stage_dir}/followups', exist_ok=True)
    listed = json.load(open(f'{stage_dir}/targets-{ns.set}.json'))
    checked_file = f'{stage_dir}/checked-{ns.set}.json'
    checked = json.load(open(checked_file)) if os.path.exists(checked_file) else {}
    out, bad = {}, []
    for name, entry in listed.items():
        d, item = entry['dir'], entry['itemId']
        why = None
        chosen = None
        if not (os.path.exists(f'{d}/FOLLOWUP.md') and os.path.exists(f'{d}/target.json')):
            why = 'no request'
        else:
            try:
                chosen = str(json.load(open(f'{d}/target.json')).get('decision', '')).strip().lstrip('#').strip()
            except ValueError:
                chosen = None
            if chosen not in entry['eligible']:
                why = 'the target is not a listed decision'
            elif checked.get(name) is False:
                why = 'the check refused the request two times'
            elif not scan(item, f'{d}/FOLLOWUP.md', [f'{d}/tree/design', f"{REPO}/tests/evals/design-fidelity/corpus/{ITEMS[item]['family']}/{item}/base"]):
                why = 'the scan refused the request'
        filed = f'{stage_dir}/followups/{name}.md'
        if why:
            bad.append(f'{name}: {why}')
            if os.path.exists(filed):
                os.remove(filed)
            continue
        shutil.copy2(f'{d}/FOLLOWUP.md', filed)
        out[name] = {'itemId': item, 'seed': entry['seed'], 'source': entry['source'], 'decision': chosen, **entry['eligible'][chosen]}
    json.dump(out, open(f'{stage_dir}/requests-{ns.set}.json', 'w'), indent=1)
    print(json.dumps({'status': 'ran', 'requests': len(out), 'dropped': bad}))


def main():
    if len(sys.argv) > 1 and sys.argv[1] == 'merge':
        return merge(sys.argv[2])
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['plan', 'prepare', 'finish', 'finish-start', 'finish-wait', 'labels', 'targets', 'requests'])
    parser.add_argument('--set', required=True, choices=['dev', 'heldout'])
    parser.add_argument('--stage', required=True)
    parser.add_argument('--cells', nargs='+', default=[])
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--transcripts', default=ARGS.get('transcripts', ''))
    ns = parser.parse_args()
    if ns.command == 'plan':
        runs = plan(ns)
        print(json.dumps({'planned': len(runs), 'first': runs[0]['runId'] if runs else None}))
    elif ns.command == 'prepare':
        prepare(ns)
    elif ns.command == 'finish':
        finish(ns)
    elif ns.command == 'finish-start':
        finish_start(ns)
    elif ns.command == 'finish-wait':
        finish_wait(ns)
    elif ns.command == 'targets':
        targets(ns)
    elif ns.command == 'requests':
        requests(ns)
    else:
        labels(ns)


if __name__ == '__main__':
    main()
