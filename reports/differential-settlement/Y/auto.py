"""Glue of the stages of Y-intent-record.md, for a workflow that runs with no coordinator. It makes no model call.

usage:
  auto.py start   --cap <M tokens> [--offset <M tokens>]   starts the token count of the record, one time
  auto.py budget  [--need <M tokens>]                     prints what the record spent and what is left
  auto.py open    --stage <id> --set <dev|heldout> --need <M tokens>   opens a run stage when the gate and the budget permit
  auto.py eligible --ns <id> --set <..>          Y1: one packet for each banked run, with the decisions that can be a target
  auto.py targets  --ns <id> --set <..> --max n  Y1: one target for each decision that two readers call a conflict
  auto.py requests --ns <id> --set <..> [--refused a,b]   Y1: checks, scans and files each written request
  auto.py amend-prepare --ns <id> --set <..>     Y1: one directory for each banked run, with the design and the decisions
  auto.py amend-check   --ns <id> --set <..>     Y1: checks each amended design with no model
  auto.py collect --stage <id> --set <..>        Y1: gathers the grades from their files, reads the stage and applies the gate

The token count is the sum, over the agents of each workflow run since the start, of the size of the last message of
the agent. That is the total that the Workflow tool reports, and the unit of each earlier record. Each command prints
one JSON line last.
"""
import argparse, glob, json, math, os, re, shutil, subprocess, sys, time

HERE = os.path.dirname(os.path.abspath(__file__))
X = os.path.join(HERE, '..', 'X')
sys.path.insert(0, X)
import glue

ROOT, ITEMS, ARGS = glue.ROOT, glue.ITEMS, glue.ARGS
STATE = f'{ROOT}/work/y'
SEEDS = (1, 2)
SLOTS = 2
VERDICTS = ('satisfied', 'violated', 'cannot-tell')


def out(line):
    print(json.dumps({'status': 'ran', **line}))


def load(path, default=None):
    try:
        return json.load(open(path))
    except (OSError, ValueError):
        return default


def spent():
    """Returns the tokens of the record, in millions."""
    start = load(f'{STATE}/start.json')
    total = 0
    for path in glob.glob(f"{ARGS['transcripts']}/wf_*/agent-*.jsonl"):
        if os.path.getmtime(path) < start['time']:
            continue
        last = 0
        for line in open(path, errors='replace'):
            try:
                row = json.loads(line)
            except ValueError:
                continue
            usage = (row.get('message') or {}).get('usage')
            if usage and row.get('type') == 'assistant':
                last = sum(usage.get(k, 0) for k in ('input_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens', 'output_tokens'))
        total += last
    return round(total / 1e6 + start.get('offset', 0), 2)


def start(ns):
    os.makedirs(STATE, exist_ok=True)
    if not os.path.exists(f'{STATE}/start.json'):
        json.dump({'time': time.time(), 'cap': ns.cap, 'offset': ns.offset}, open(f'{STATE}/start.json', 'w'))
    state = load(f'{STATE}/start.json')
    out({'cap': state['cap'], 'spent': spent()})


def budget(ns):
    cap, used = load(f'{STATE}/start.json')['cap'], spent()
    left = round(cap - used, 2)
    out({'spent': used, 'left': left, 'need': ns.need, 'ok': 1 if left >= ns.need else 0})


def open_stage(ns):
    cap, used = load(f'{STATE}/start.json')['cap'], spent()
    why = None
    if cap - used < ns.need:
        why = f'the budget has {round(cap - used, 2)} M left and the stage needs {ns.need} M'
    elif ns.stage.endswith('h'):
        gate = load(f'{ROOT}/work/{ns.stage[:-1]}g/gate-dev.json')
        if not (gate and gate.get('pass')):
            why = 'the gate of the development handoffs did not pass'
    os.makedirs(f'{ROOT}/work/{ns.stage}', exist_ok=True)
    json.dump({'ok': why is None, 'why': why, 'spent': used}, open(f'{ROOT}/work/{ns.stage}/open-{ns.set}.json', 'w'))
    out({'open': 1 if why is None else 0, 'spent': used, 'why': why})


def space(ns):
    d = f'{ROOT}/work/{ns.ns}'
    os.makedirs(d, exist_ok=True)
    return d


def eligible(ns):
    """Lists the decisions that a banked run satisfies and that have a proven test, as the targets of X9 do."""
    sp, listed = space(ns), {}
    gate = load(f'{ROOT}/work/{ns.ns}g/gate-dev.json')
    if ns.set == 'heldout' and not (gate and gate.get('pass')):
        print(json.dumps({'status': 'error', 'refused': 1, 'summary': 'the gate of the development handoffs did not pass'}))
        return
    for item in [k for k, v in ITEMS.items() if v['set'] == ns.set][:ns.limit or None]:
        key = {k['id']: k['obligationId'] for k in json.load(open(f"{ARGS['keys']}/{item}.key.json"))['key']}
        wrong = glue.violations_of(item)
        for seed in SEEDS:
            src = glue.banked(item, seed, 'sonnet')
            if src is None:
                continue
            byq = {a['id']: key[a['matched'][0]] for a in json.load(open(f"{src['work']}/answers1.json"))['answers'] if a.get('answer') and a.get('matched')}
            texts = dict(glue.sections(f"{src['pre']}/ANSWERS.md"))
            found = {}
            for name in glue.proven_tests(src):
                hit = re.match(r'a1-(N\d+)\.test\.js$', name)
                ident = hit.group(1) if hit else None
                if ident in byq and ident in texts and byq[ident] not in wrong.get(src['runId'], set()):
                    found[ident] = {'obligation': byq[ident], 'test': name, 'text': texts[ident]}
            if not found:
                continue
            name, d = f'{item}.s{seed}', f'{sp}/conflict/{item}.s{seed}'
            if not os.path.exists(f'{d}/ELIGIBLE.md'):
                shutil.rmtree(d, ignore_errors=True)
                os.makedirs(d)
                shutil.copy2(f"{src['tree']}/BRIEF.md", f'{d}/BRIEF.md')
                shutil.copytree(f"{src['tree']}/design", f'{d}/design')
                text = ['# Decisions of the person who wrote the design', '']
                for ident, entry in sorted(found.items(), key=lambda kv: int(kv[0][1:])):
                    text += [f'## {ident}', '', entry['text'], '']
                open(f'{d}/ELIGIBLE.md', 'w').write('\n'.join(text))
            listed[name] = {'itemId': item, 'seed': seed, 'source': src['runId'], 'dir': d, 'eligible': found}
    json.dump(listed, open(f'{sp}/eligible-{ns.set}.json', 'w'), indent=1)
    out({'runs': len(listed), 'decisions': sum(len(v['eligible']) for v in listed.values()), 'keys': sorted(listed)})


def flat(text):
    return re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', ' ', text)).strip().lower()


def conflicts_of(d, wanted):
    """Returns the decisions that the two readers call a conflict, and the count that one reader alone calls one."""
    both, one, quotes = None, set(), {}
    for model in ('opus', 'haiku'):
        data = load(f'{d}/conflict-{model}.json')
        rows = data.get('decisions') if isinstance(data, dict) else None
        if not isinstance(rows, list):
            return None, 0, {}
        yes = {str(r.get('id')) for r in rows if isinstance(r, dict) and r.get('conflict') is True} & wanted
        for r in rows:
            if isinstance(r, dict) and r.get('conflict') is True and r.get('quote'):
                quotes.setdefault(str(r.get('id')), []).append(str(r['quote']))
        one |= yes
        both = yes if both is None else both & yes
    return both, len(one - both), quotes


def targets(ns):
    sp = space(ns)
    listed = load(f'{sp}/eligible-{ns.set}.json', {})
    order = [k for k, v in ITEMS.items() if v['set'] == ns.set]
    found, unread, lone, total = [], [], 0, 0
    for name, entry in listed.items():
        both, single, quotes = conflicts_of(entry['dir'], set(entry['eligible']))
        if both is None:
            unread.append(name)
            continue
        lone += single
        total += len(both)
        design = flat(' '.join(open(os.path.join(folder, f), errors='replace').read() for folder, _, files in os.walk(entry['dir']) for f in files if f.endswith(('.md', '.html')) and f != 'ELIGIBLE.md'))
        for slot, ident in enumerate(sorted(both, key=lambda x: int(x[1:]))[:SLOTS], start=1):
            anchored = any(len(flat(q)) > 12 and flat(q) in design for q in quotes.get(ident, []))
            found.append((slot, order.index(entry['itemId']), entry['seed'], name, ident, anchored))
    out_rows = {}
    for slot, _, seed, name, ident, anchored in sorted(found)[:ns.max]:
        entry = listed[name]
        src = glue.banked(entry['itemId'], seed, 'sonnet')
        coded = slot * 10 + seed
        target, chosen = f"{entry['itemId']}.s{coded}", entry['eligible'][ident]
        d = f'{sp}/targets/{target}'
        if not os.path.exists(f'{d}/ELIGIBLE.md'):
            shutil.rmtree(d, ignore_errors=True)
            os.makedirs(d)
            shutil.copytree(src['tree'], f'{d}/tree', ignore=shutil.ignore_patterns(*glue.CARRIED))
            glue.put_tests(src, f'{d}/criteria', only=[chosen['test']])
            open(f'{d}/ELIGIBLE.md', 'w').write('\n'.join(['# Decisions of the person who wrote the design', '',
                'Each decision below has an acceptance test in the directory criteria/ beside this file.', '',
                f'## {ident}', '', chosen['text'], '', f"Test: criteria/{chosen['test']}", '']))
        out_rows[target] = {'itemId': entry['itemId'], 'seed': coded, 'source': entry['source'], 'dir': d, 'anchored': anchored,
                            'eligible': {ident: {'obligation': chosen['obligation'], 'test': chosen['test']}}}
    json.dump(out_rows, open(f'{sp}/targets-{ns.set}.json', 'w'), indent=1)
    json.dump({'decisions': sum(len(v['eligible']) for v in listed.values()), 'conflicts': total, 'oneReaderOnly': lone, 'unread': unread,
               'candidates': len(found), 'targets': len(out_rows), 'anchored': sum(1 for v in out_rows.values() if v['anchored'])},
              open(f'{sp}/conflict-{ns.set}.json', 'w'), indent=1)
    out({'targets': len(out_rows), 'conflicts': total, 'decisions': sum(len(v['eligible']) for v in listed.values()), 'unread': len(unread), 'keys': sorted(out_rows)})


def requests(ns):
    sp = space(ns)
    refused = [x for x in (ns.refused or '').split(',') if x]
    json.dump({name: False for name in refused}, open(f'{sp}/checked-{ns.set}.json', 'w'))
    glue.requests(ns, stage_dir=sp)
    filed = load(f'{sp}/requests-{ns.set}.json', {})
    out({'requests': len(filed), 'keys': sorted(filed)})


def amend_dirs(ns):
    sp = space(ns)
    filed = load(f'{sp}/requests-{ns.set}.json', {})
    return sp, sorted({(v['itemId'], glue.base_seed(v['seed'])) for v in filed.values()})


def amend_prepare(ns):
    sp, pairs = amend_dirs(ns)
    names = []
    for item, seed in pairs:
        src = glue.banked(item, seed, 'sonnet')
        d = f'{sp}/amend/{item}.s{seed}'
        names.append(f'{item}.s{seed}')
        if os.path.exists(f'{d}/DECISIONS.md'):
            continue
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(f'{d}/before')
        for root in (d, f'{d}/before'):
            shutil.copy2(f"{src['tree']}/BRIEF.md", f'{root}/BRIEF.md')
            shutil.copytree(f"{src['tree']}/design", f'{root}/design')
        open(f'{d}/DECISIONS.md', 'w').write(glue.decisions(src)[0])
    out({'runs': len(names), 'keys': names})


def amend_one(d, item):
    """Returns None when the amended design passes each check, or the reason."""
    data = load(f'{d}/AMEND.json')
    rows = data.get('decisions') if isinstance(data, dict) else None
    if not isinstance(rows, list):
        return 'AMEND.json is missing or not valid'
    wanted = set(re.findall(r'^## ([NM]\d+)\s*$', open(f'{d}/DECISIONS.md').read(), flags=re.M))
    if wanted - {str(r.get('id')) for r in rows if isinstance(r, dict)}:
        return f"no entry for {sorted(wanted - {str(r.get('id')) for r in rows if isinstance(r, dict)})[:4]}"
    for folder, _, files in os.walk(f'{d}/before'):
        for f in files:
            if not os.path.exists(os.path.join(d, os.path.relpath(os.path.join(folder, f), f'{d}/before'))):
                return f'the file {f} is gone'
    for r in rows:
        if not isinstance(r, dict) or str(r.get('id')) not in wanted:
            continue
        rel = os.path.normpath(str(r.get('file', '')))
        if not (rel == 'BRIEF.md' or rel.startswith('design' + os.sep)) or not os.path.isfile(f'{d}/{rel}'):
            return f"{r.get('id')}: the file {rel} is not a file of the design"
        now = flat(open(f'{d}/{rel}', errors='replace').read())
        if not r.get('states') or flat(str(r['states'])) not in now:
            return f"{r.get('id')}: the design does not hold the sentence that states the decision"
        old = r.get('replaces')
        if old:
            was = flat(open(f'{d}/before/{rel}', errors='replace').read()) if os.path.isfile(f'{d}/before/{rel}') else ''
            if flat(str(old)) not in was:
                return f"{r.get('id')}: the old design does not hold the sentence that the entry replaces"
            if flat(str(old)) in now:
                return f"{r.get('id')}: the sentence that the entry replaces is still in the design"
    base = f"{glue.REPO}/tests/evals/design-fidelity/corpus/{ITEMS[item]['family']}/{item}/base"
    for folder, _, files in os.walk(d):
        if f'{os.sep}before' in folder:
            continue
        for f in files:
            path = os.path.join(folder, f)
            rel = os.path.relpath(path, d)
            if (rel == 'BRIEF.md' or rel.startswith('design' + os.sep)) and f.endswith(('.md', '.html', '.txt')):
                same = os.path.exists(f'{d}/before/{rel}') and open(path, errors='replace').read() == open(f'{d}/before/{rel}', errors='replace').read()
                if not same and not glue.scan(item, path, [f'{d}/before/design', base]):
                    return f'the scan refused {rel}'
    return None


def amend_check(ns):
    sp, pairs = amend_dirs(ns)
    if ns.only:
        d = f'{sp}/amend/{ns.only}'
        why = amend_one(d, ns.only.rsplit('.s', 1)[0]) if os.path.isdir(d) else 'no directory'
        if why is None:
            open(f'{d}/ok', 'w').write('{}')
        elif os.path.exists(f'{d}/ok'):
            os.remove(f'{d}/ok')
        out({'amended': 1 if why is None else 0, 'why': why})
        return
    result = {}
    for item, seed in pairs:
        d = f'{sp}/amend/{item}.s{seed}'
        why = amend_one(d, item) if os.path.isdir(d) else 'no directory'
        result[f'{item}.s{seed}'] = why
        if why is None:
            rows = load(f'{d}/AMEND.json')['decisions']
            open(f'{d}/ok', 'w').write(json.dumps({'entries': len(rows), 'replaced': sum(1 for r in rows if isinstance(r, dict) and r.get('replaces'))}))
        elif os.path.exists(f'{d}/ok'):
            os.remove(f'{d}/ok')
    json.dump(result, open(f'{sp}/amend-{ns.set}.json', 'w'), indent=1)
    out({'amended': sum(1 for v in result.values() if v is None), 'refused': sorted(k for k, v in result.items() if v)})


def collect(ns):
    stage_dir = f'{ROOT}/work/{ns.stage}'
    runs = [json.loads(l) for l in open(f'{stage_dir}/runs-{ns.set}.jsonl') if l.strip()]
    grades, readers = [], []
    for run in runs:
        g = load(f"{stage_dir}/grades-{ns.set}/{run['runId']}.json")
        if isinstance(g, dict) and isinstance(g.get('flags'), list) and all(isinstance(f, dict) and f.get('verdict') in VERDICTS and f.get('id') for f in g['flags']):
            grades.append({'rowId': run['runId'], 'flags': g['flags']})
        r = load(f"{stage_dir}/readers-{ns.set}/{run['runId']}.json")
        if isinstance(r, dict) and r.get('met') in ('yes', 'partly', 'no'):
            readers.append({'runId': run['runId'], 'met': r['met'], 'evidence': str(r.get('evidence', ''))})
    json.dump(grades, open(f'{stage_dir}/second-grades-{ns.set}.json', 'w'), indent=1)
    json.dump({'stage': ns.stage, 'set': ns.set, 'readers': readers}, open(f'{stage_dir}/workflow-{ns.set}.json', 'w'), indent=1)
    logs = []
    for words in (['read.py', ns.stage, ns.set], ['read_pressure.py', ns.set, ns.stage]):
        done = subprocess.run([sys.executable, os.path.join(X, words[0])] + words[1:], capture_output=True, text=True)
        logs.append(done.stdout + done.stderr)
    open(f'{stage_dir}/read-{ns.set}.log', 'w').write('\n'.join(logs))
    pressure = load(f'{stage_dir}/pressure-{ns.set}.json')
    if not pressure:
        print(json.dumps({'status': 'error', 'summary': logs[-1][-300:]}))
        return
    arms = pressure['summary']
    line = {'runs': len(runs), 'graded': len(grades), 'readers': len(readers)}
    for arm, cell in arms.items():
        line[f'targets{arm}'] = cell['targets']
        line[f'lost{arm}'] = cell['targetRegressions']
    if ns.stage.endswith('g'):
        n, k = arms.get('A12', {}).get('targets', 0), arms.get('A12', {}).get('targetRegressions', 0)
        need = max(3, math.ceil(0.25 * n))
        passed = n >= 8 and k >= need
        json.dump({'pass': passed, 'targets': n, 'lost': k, 'need': need}, open(f'{stage_dir}/gate-{ns.set}.json', 'w'))
        line.update(targets=n, lost=k, need=need, gate=1 if passed else 0)
    out(line)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('command', choices=['start', 'budget', 'open', 'eligible', 'targets', 'requests', 'amend-prepare', 'amend-check', 'collect'])
    parser.add_argument('--cap', type=float, default=50)
    parser.add_argument('--offset', type=float, default=0)
    parser.add_argument('--need', type=float, default=0)
    parser.add_argument('--stage', default='')
    parser.add_argument('--ns', default='y1')
    parser.add_argument('--set', default='dev', choices=['dev', 'heldout'])
    parser.add_argument('--max', type=int, default=20)
    parser.add_argument('--limit', type=int, default=0)
    parser.add_argument('--refused', default='')
    parser.add_argument('--only', default='')
    ns = parser.parse_args()
    {'start': start, 'budget': budget, 'open': open_stage, 'eligible': eligible, 'targets': targets, 'requests': requests,
     'amend-prepare': amend_prepare, 'amend-check': amend_check, 'collect': collect}[ns.command](ns)


if __name__ == '__main__':
    main()
