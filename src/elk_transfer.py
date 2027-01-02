"""Test an external source on the original Polish target without imputing sensors."""
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.pipeline import make_pipeline
from threadpoolctl import threadpool_limits
from xgboost import XGBClassifier

from elk_creek import OUT, samples
from run import load, split, metrics, CAT, ROOT, SEED
from screening import partitions, cutoff


def common_features(events, w):
    # UCI's nbumps2..nbumps89 count events by energy decade.
    e = events.set_index('time').energy
    bins = {}
    for exponent in range(2, 9):
        upper = exponent+1 if exponent < 8 else 10
        name = 'nbumps' + (str(exponent) if exponent < 8 else '89')
        bins[name] = ((e >= 10**exponent) & (e < 10**upper)).resample('8h').sum()
    counts = pd.DataFrame(bins).reindex(w.index, fill_value=0)
    frame = counts.assign(energy=w['sum'], maxenergy=w['max'])
    _, labels = samples(w, 10000)
    return frame.shift(1).loc[labels.index], labels


def fit_score(x, y, predict, weights=None):
    categories = [c for c in CAT if c in x]
    model = make_pipeline(ColumnTransformer([
        ('cat', OneHotEncoder(handle_unknown='ignore', sparse_output=False), categories),
        ('num', StandardScaler(), x.columns.difference(categories).tolist())]),
        XGBClassifier(n_estimators=90, max_depth=3, learning_rate=.05, n_jobs=1,
                      scale_pos_weight=(y.eq(0).sum()/y.sum() if weights is None else 1.),
                      random_state=SEED))
    model.fit(x, y, xgbclassifier__sample_weight=weights)
    return model.predict_proba(predict)[:,1].astype(float)


def balanced(y):
    return (1/y.map(y.value_counts())).to_numpy()


def evaluate(u, y, ex, ey, extra, tr, val, test, audit=False):
    ids = val.append(test)
    target = u[ex.columns]
    a = y.loc[tr]
    joined = pd.concat([target.loc[tr], ex], ignore_index=True)
    pooled = pd.concat([a, ey], ignore_index=True)
    weights = np.r_[balanced(a), balanced(ey)] * len(joined)/4
    methods = {
        'uci': fit_score(u.loc[tr], a, u.loc[ids]),
        'common': fit_score(target.loc[tr], a, target.loc[ids]),
        'pooled': fit_score(joined, pooled, target.loc[ids], weights),
        'extra_score': fit_score(extra.loc[tr], a, extra.loc[ids]),
    }
    results = []
    records = pd.DataFrame({'actual': y.loc[test]})
    for name, s in methods.items():
        v, scores = s[:len(val)], s[len(val):]
        threshold = cutoff(y.loc[val], v)
        records[name] = scores
        results.append(dict(method=name, threshold=threshold,
                            **metrics(y.loc[test], scores, threshold)))
    if audit:
        frozen = pd.read_csv(ROOT/'test.csv', index_col='id').loc[test]
        np.testing.assert_allclose(records.uci, frozen.score2, atol=1e-6)
        np.testing.assert_array_equal(records.actual, frozen.actual)
        records.to_csv(OUT/'transfer_scores.csv')
    return results


@threadpool_limits.wrap(limits=1)
def main():
    w = pd.read_csv(OUT/'windows.csv', index_col=0, parse_dates=True)
    ex, ey = common_features(pd.read_parquet(OUT/'events.parquet'), w)
    # Leave the time validation/test portions of Elk Creek untouched.
    n = int(len(ex)*.6)
    ex, ey = ex.iloc[:n], ey.iloc[:n]
    u, y = load()
    print('External windows, positives:', n, ey.sum())
    extra = u.assign(elk_score=fit_score(ex, ey, u[ex.columns]))
    tr, val, test = split(u, y)
    ids = tr.union(val)
    folds = []
    for seed, fold, a, b, c in partitions(u.loc[ids], y.loc[ids]):
        for row in evaluate(u, y, ex, ey, extra, a, b, c):
            folds.append(dict(seed=seed, fold=fold, **row))
    dev = pd.DataFrame(folds)
    dev.to_csv(OUT/'transfer_folds.csv', index=False)
    print(dev.groupby('method')[['precision','recall','ap','auc']].mean().round(4))
    audit = pd.DataFrame(evaluate(u, y, ex, ey, extra, tr, val, test, audit=True))
    audit.to_csv(OUT/'transfer.csv', index=False)
    print(audit.round(5).to_string(index=False))


if __name__ == '__main__':
    main()
