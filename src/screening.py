"""Reproducible exploratory screening study. No changes to the frozen dashboard.

python src/screening.py           # screen candidates using development rows only
python src/screening.py --audit   # also audit the locked choice on the old split
"""

import argparse

import numpy as np
import pandas as pd
from sklearn.model_selection import StratifiedGroupKFold
from threadpoolctl import threadpool_limits

from run import (
    CAT,
    ROOT,
    SEED,
    LogisticRegression,
    RandomForestClassifier,
    StandardScaler,
    OneHotEncoder,
    ColumnTransformer,
    make_pipeline,
    XGBClassifier,
    load,
    metrics,
    split,
)

BASE = "xgb"
REPEATS = (11, 23, 37, 53, 71)
OUTPUT = ROOT.parent / "local" / "screening"


def features(x):
    """Row-level transforms only. No shift IDs, target labels or neighbors."""
    compact = x[CAT].copy()
    for col in ["genergy", "gpuls", "nbumps", "energy", "maxenergy"]:
        compact[col] = np.log1p(x[col])
    for col in ["gdenergy", "gdpuls"]:
        compact[col] = np.arcsinh(x[col] / 50)
    rich = compact.copy()
    rich["energy_per_pulse"] = np.log1p(x.genergy / x.gpuls.clip(lower=1))
    rich["energy_per_bump"] = np.log1p(x.energy / x.nbumps.clip(lower=1))
    rich["high_count"] = x[
        ["nbumps4", "nbumps5", "nbumps6", "nbumps7", "nbumps89"]
    ].sum(axis=1)
    rich["count_1k"] = x.nbumps3
    return compact, rich


def predict(x, train_y, targets):
    """Fit on training rows and score validation and evaluation in one pass."""
    tr = train_y.index
    ratio = (train_y == 0).sum() / train_y.sum()
    compact, rich = features(x)

    def scores(frame, classifier):
        pipe = make_pipeline(
            ColumnTransformer(
                [
                    (
                        "cat",
                        OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                        CAT,
                    ),
                    ("num", StandardScaler(), frame.columns.difference(CAT).tolist()),
                ]
            ),
            classifier,
        )
        pipe.fit(frame.loc[tr], train_y)
        return pipe.predict_proba(frame.loc[targets])[:, 1].astype(float)

    def boost(frame, depth, weight):
        return scores(
            frame,
            XGBClassifier(
                n_estimators=90,
                max_depth=depth,
                learning_rate=0.05,
                n_jobs=1,
                scale_pos_weight=weight,
                random_state=SEED,
            ),
        )

    def linear(frame):
        return scores(
            frame, LogisticRegression(class_weight="balanced", max_iter=1000, C=0.1)
        )

    out = {
        BASE: boost(x, 3, ratio),
        "shallow": boost(x, 2, ratio),
        "mild_weight": boost(x, 3, np.sqrt(ratio)),
        "log_lr": linear(compact),
        "ratio_lr": linear(rich),
        "ratio_xgb": boost(rich, 2, ratio),
        "smooth_rf": scores(
            rich,
            RandomForestClassifier(
                n_estimators=200,
                min_samples_leaf=20,
                class_weight="balanced",
                random_state=SEED,
                n_jobs=1,
            ),
        ),
    }
    out["blend"] = (out["ratio_lr"] + out["ratio_xgb"] + out["smooth_rf"]) / 3
    return out


def cutoff(val_y, val_score, goal=0.8):
    # Match the original 0.01 grid, including scores equal to the threshold.
    pos = val_score[np.asarray(val_y) == 1]
    if not len(pos):
        raise ValueError("Validation requires positive cases")
    return max(j / 100 for j in range(101) if (pos >= j / 100).mean() >= goal)


def evaluate(y, score, t):
    result = metrics(y, score, t)
    # Diagnostic only. Rank by score without reading labels, then measure hits.
    order = np.argsort(-score, kind="stable")
    ranked = np.asarray(y)[order]
    for percent in (10, 20, 50):
        result[f"hits{percent}"] = int(ranked[: round(len(y) * percent / 100)].sum())
    result["alerts"] = result["tp"] + result["fp"]
    return result


def partitions(x, y):
    groups = pd.factorize(pd.MultiIndex.from_frame(x))[0]
    for seed in REPEATS:
        splitter = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=seed)
        folds = [x.index[idx] for _, idx in splitter.split(x, y, groups)]
        for i, test in enumerate(folds):
            val = folds[(i + 1) % len(folds)]
            train = x.index.difference(val.union(test))
            yield seed, i, train, val, test


def develop(x, y):
    rows = []
    for seed, i, train, val, test in partitions(x, y):
        models = predict(x, y.loc[train], val.append(test))
        t0 = cutoff(y.loc[val], models[BASE][: len(val)])
        for name, s in models.items():
            t = cutoff(y.loc[val], s[: len(val)])
            _, first = rerank(models[BASE][len(val) :], s[len(val) :], t0)
            rows.append(
                dict(
                    first_hits=int(y.loc[test].iloc[first].sum()),
                    first_n=len(first),
                    seed=seed,
                    fold=i,
                    model=name,
                    threshold=t,
                    n=len(test),
                    positives=int(y.loc[test].sum()),
                    **evaluate(y.loc[test], s[len(val) :], t),
                )
            )
    return pd.DataFrame(rows)


def select(dev):
    # Prioritize precision while maintaining mean recall and ranking quality.
    means = dev.groupby("model")[
        ["precision", "recall", "ap", "alerts", "hits10", "hits20", "hits50"]
    ].mean()
    baseline = means.loc[BASE]
    eligible = means[(means.recall >= baseline.recall) & (means.ap >= baseline.ap)]
    return eligible.precision.idxmax(), means


def rerank(scores, priority, threshold, fraction=0.20):
    """Preserve every original flag. Give reviewers a fixed first batch."""
    idx = np.flatnonzero(scores >= threshold)
    order = idx[np.argsort(-priority[idx], kind="stable")]
    return order, order[: round(len(scores) * fraction)]


def expanded_fit(x, y, ids, test, choice):
    # One OOF score per development row per seed. A label never trains its
    # own predictor. Refit once on all development rows using the OOF cutoff.
    names = list(dict.fromkeys((BASE, choice)))
    dev = x.loc[ids]
    target = y.loc[ids]
    sums = pd.DataFrame(0.0, index=ids, columns=names)
    for _, _, train, val, hold in partitions(dev, target):
        scores = predict(dev, target.loc[train.union(val)], hold)
        for name in names:
            sums.loc[hold, name] += scores[name]
    result = predict(x, target, test)
    return {
        m: (cutoff(target, (sums[m] / len(REPEATS)).values), result[m]) for m in names
    }


def audit(x, y, tr, val, test, choice):
    """Revisit the historical test split. Do not use its results to reselect."""
    scores = predict(x, y.loc[tr], val.append(test))
    frozen = pd.read_csv(ROOT / "test.csv", index_col="id").loc[test]
    np.testing.assert_allclose(scores[BASE][len(val) :], frozen.score2, atol=1e-6)
    np.testing.assert_array_equal(frozen.actual, y.loc[test])
    cases = pd.DataFrame({"actual": y.loc[test]})
    rows = []
    for name in dict.fromkeys((BASE, choice)):
        val_s, s = scores[name][: len(val)], scores[name][len(val) :]
        cases[name] = s
        for goal in (0.8, 0.6, 0.4):
            t = cutoff(y.loc[val], val_s, goal)
            rows.append(
                dict(
                    model=name, target=goal, threshold=t, **evaluate(y.loc[test], s, t)
                )
            )
            if goal == 0.8:
                cases[name + "_flag"] = (s >= t).astype(int)
                cases[name + "_rank"] = (
                    cases[name].rank(method="first", ascending=False).astype(int)
                )
    expanded = expanded_fit(x, y, tr.union(val), test, choice)
    for name, (t, s) in expanded.items():
        label = "refit_" + name
        cases[label] = s
        rows.append(
            dict(model=label, target=0.8, threshold=t, **evaluate(y.loc[test], s, t))
        )
    cases.index.name = "id"
    t0 = rows[0]["threshold"]
    order, first = rerank(cases[BASE].values, cases[choice].values, t0)
    queue = cases.iloc[order].copy()
    queue.insert(0, "priority", np.arange(len(queue)) < len(first))
    queue.insert(0, "review_rank", np.arange(1, len(queue) + 1))
    queue["baseline_rank"] = queue[BASE + "_rank"]
    queue.to_csv(OUTPUT / "review.csv")
    columns = {
        "review_rank": "复核顺序",
        "baseline_rank": "原分数顺序",
        "priority": "首批复核",
        BASE: "原模型分数",
        "priority_score": "排序分数",
        "actual": "下一班实际标签（仅回查）",
    }
    queue["priority_score"] = queue[choice]
    queue["priority"] = queue.priority.map({True: "是", False: "否"})
    queue[list(columns)].rename(columns=columns).to_csv(
        OUTPUT / "复核清单.csv", encoding="utf-8-sig", index_label="记录编号"
    )
    for key in ("baseline_rank", "review_rank"):
        hits = int(queue.loc[queue[key] <= len(first), "actual"].sum())
        print(
            f"{key}: {hits}/{len(first)} in first batch, {queue.actual.sum()}/{len(queue)} overall"
        )
    cases.to_csv(OUTPUT / "cases.csv")
    summary = pd.DataFrame(rows)
    summary.to_csv(OUTPUT / "audit.csv", index=False)
    print(summary.round(4).to_string(index=False))
    print(cases.loc[[1738, 363]].round(4).to_string())


@threadpool_limits.wrap(limits=1)
def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--audit", action="store_true")
    args = parser.parse_args()
    x, y = load()
    tr, val, test = split(x, y)
    dev_ids = tr.union(val)
    dev = develop(x.loc[dev_ids], y.loc[dev_ids])
    choice, table = select(dev)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    dev.to_csv(OUTPUT / "folds.csv", index=False)
    table.to_csv(OUTPUT / "means.csv")
    print(table.round(4).to_string(), "\nSelected:", choice, flush=True)
    hits = dev.pivot(index=["seed", "fold"], columns="model", values="first_hits")
    delta = hits[choice] - hits[BASE]
    print(
        f"First batch wins/ties/losses: {(delta>0).sum()}/{(delta==0).sum()}/{(delta<0).sum()}"
    )
    if args.audit:
        audit(x, y, tr, val, test, choice)


if __name__ == "__main__":
    main()
