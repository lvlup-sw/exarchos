"""Stage 0, second family of forms: an additive ridge model over one-hot features, one handoff held out in turn."""
import collections, itertools, json, sys
sys.path.insert(0, '.')
import fit

def design(points, feats, cols=None):
    keys = [[f'{f}={p[f]}' for f in feats] for p in points]
    if cols is None:
        cols = sorted({k for row in keys for k in row})
    index = {c: i for i, c in enumerate(cols)}
    X = [[0.0] * len(cols) + [1.0] for _ in points]
    for r, row in enumerate(keys):
        for k in row:
            if k in index: X[r][index[k]] = 1.0
    return X, cols

def solve(A, b):
    n = len(A); M = [row[:] + [b[i]] for i, row in enumerate(A)]
    for c in range(n):
        piv = max(range(c, n), key=lambda r: abs(M[r][c])); M[c], M[piv] = M[piv], M[c]
        if abs(M[c][c]) < 1e-12: M[c][c] = 1e-12
        for r in range(n):
            if r != c and M[r][c]:
                f = M[r][c] / M[c][c]
                for k in range(c, n + 1): M[r][k] -= f * M[c][k]
    return [M[i][n] / M[i][i] for i in range(n)]

def ridge(X, y, alpha):
    n = len(X[0])
    A = [[sum(X[r][i] * X[r][j] for r in range(len(X))) + (alpha if i == j and i < n - 1 else 0.0) for j in range(n)] for i in range(n)]
    b = [sum(X[r][i] * y[r] for r in range(len(X))) for i in range(n)]
    return solve(A, b)

def select(points, scores, feats, decay, budget):
    left = list(range(len(points))); taken = []; counts = collections.Counter()
    while left and len(taken) < budget:
        def s(i):
            b = (points[i]['row'], points[i]['label']) if 'label' in feats else (points[i]['row'], points[i]['class'])
            return scores[i] * decay ** counts[b] if scores[i] > 0 else scores[i]
        best = max(left, key=lambda i: (s(i), -points[i]['rank']))
        left.remove(best); taken.append(points[best])
        b = (points[best]['row'], points[best]['label']) if 'label' in feats else (points[best]['row'], points[best]['class'])
        counts[b] += 1
    return taken

def loo(data, feats, alpha, decay, binary, budget=fit.BUDGET):
    got = 0
    for held in fit.ITEMS:
        train = [p for it in fit.ITEMS if it != held for p in data[it]['points']]
        X, cols = design(train, feats)
        y = [(1.0 if p['target'] > 0 else 0.0) if binary else float(p['target']) for p in train]
        w = ridge(X, y, alpha)
        Xh, _ = design(data[held]['points'], feats, cols)
        scores = [sum(a * b for a, b in zip(row, w)) for row in Xh]
        got += fit.covered(data[held], select(data[held]['points'], scores, feats, decay, budget))
    return got

data = fit.load()
sets = [('row', 'class', 'status', 'example', 'label', 'readings'), ('row', 'class', 'status', 'example', 'readings'), ('row', 'status', 'label'), ('row', 'class', 'status', 'label'), ('row', 'status', 'example', 'label'), ('row', 'class', 'status')]
rows = []
for feats, alpha, decay, binary in itertools.product(sets, (1, 3, 10), (1.0, 0.7, 0.5), (False, True)):
    rows.append((loo(data, feats, alpha, decay, binary), feats, alpha, decay, binary))
rows.sort(key=lambda r: -r[0])
print('forms tried:', len(rows), 'gate needs 55.2 of 92')
for got, feats, alpha, decay, binary in rows[:15]:
    print(f'  {got:3d} ({100*got/92:5.1f}%) feats={"+".join(feats)} alpha={alpha} decay={decay} binary={binary}')
print('worst', rows[-1][0], 'median', rows[len(rows)//2][0])
json.dump([{'covered': g, 'features': list(f), 'alpha': a, 'decay': d, 'binary': b} for g, f, a, d, b in rows], open('fit2-forms.json', 'w'), indent=1)
