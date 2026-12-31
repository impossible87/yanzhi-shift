"""Reproducible next-shift risk screening on the original UCI 266 archive."""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.io import arff
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.inspection import permutation_importance
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from xgboost import DMatrix, XGBClassifier

ROOT = Path(__file__).resolve().parents[1] / "data"
SHA = "aabe512fab65b36d1dfb462650b75cfd8d99d8cc2723e8ecb4e6f5e1caccd5a7"
CAT = ["seismic", "seismoacoustic", "shift", "ghazard"]
SEED = 42
NAMES = ["逻辑回归", "随机森林", "XGBoost"]


def load():
    source = ROOT / "seismic-bumps.arff"
    if hashlib.sha256(source.read_bytes()).hexdigest() != SHA:
        raise ValueError("Unexpected UCI 266 file. Check archive and line endings.")
    raw = pd.DataFrame(arff.loadarff(source)[0])
    raw.index += 1
    y = raw.pop("class").astype(int)
    for c in CAT:
        raw[c] = raw[c].str.decode("ascii")
    assert raw.shape == (2584, 18) and y.sum() == 170 and not raw.isna().any().any()
    return raw, y


def folds_of(x, y):
    groups = pd.factorize(pd.MultiIndex.from_frame(x))[0]
    folds = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=SEED)
    parts = [x.index[i] for _, i in folds.split(x, y, groups)]
    return parts


def split(x, y):
    parts = folds_of(x, y)
    return parts[0].append(parts[1:3]), parts[3], parts[4]


def metrics(y, s, threshold):
    tn, fp, fn, tp = map(int, confusion_matrix(y, s >= threshold, labels=[0, 1]).ravel())
    return dict(tn=tn, fp=fp, fn=fn, tp=tp, recall=tp/(tp+fn), fpr=fp/(tn+fp),
                precision=tp/max(1, tp+fp), ap=average_precision_score(y, s),
                auc=roc_auc_score(y, s))


def fit(x, y, train, anomaly=True):
    cat = [c for c in CAT if c in x]
    num = x.columns.difference(CAT).tolist()
    def pipeline(clf):
        return make_pipeline(ColumnTransformer([
            ("cat", OneHotEncoder(handle_unknown="ignore", sparse_output=False), cat),
            ("num", StandardScaler(), num)]), clf).fit(x.loc[train], y.loc[train])
    weights = (y.loc[train] == 0).sum()/y.loc[train].sum()
    models = [
        pipeline(LogisticRegression(class_weight="balanced", max_iter=1000)),
        pipeline(RandomForestClassifier(n_estimators=250, min_samples_leaf=8,
                                        class_weight="balanced", random_state=SEED, n_jobs=1)),
        pipeline(XGBClassifier(n_estimators=90, max_depth=3, learning_rate=.05, n_jobs=1,
                               scale_pos_weight=weights, random_state=SEED))]
    if not anomaly:
        return models
    iso = pipeline(IsolationForest(n_estimators=150, random_state=SEED, n_jobs=1))
    return models, iso


def explain_xgb(model, target):
    """Aggregate native TreeSHAP components back to original fields."""
    matrix = DMatrix(model[0].transform(target))
    values = model[1].get_booster().predict(matrix, pred_contribs=True)
    result = pd.DataFrame({"base": values[:, -1]}, index=target.index)
    for name, values_col in zip(model[0].get_feature_names_out(), values.T):
        prefix, col = name.split("__")
        if prefix == "cat":
            col = col.rsplit("_", 1)[0]
        result[col] = result.get(col, 0) + values_col
    margin = result.sum(axis=1).to_numpy()
    np.testing.assert_allclose(1/(1+np.exp(-margin)), model.predict_proba(target)[:, 1], atol=2e-6)
    return result


def validate(raw, columns):
    if set(raw.columns) != set(columns) or raw.empty or raw.isna().any().any():
        raise ValueError("Need exactly 18 fields, no blanks or labels.")
    raw = raw[columns].copy()
    for col in CAT:
        if not raw[col].isin(list("WN" if col == "shift" else "abcd")).all():
            raise ValueError(col)
    for col in set(columns) - set(CAT):
        v = raw[col] = pd.to_numeric(raw[col], errors="raise")
        if not np.isfinite(v).all() or ((v < 0).any() and col not in ("gdenergy", "gdpuls")):
            raise ValueError(col)
        if (col.startswith("nbumps") or col == "gpuls") and (v % 1 != 0).any():
            raise ValueError(col)
    return raw


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", type=Path, help="CSV with the 18 original features")
    parser.add_argument("--out", type=Path, default=ROOT)
    args = parser.parse_args()
    args.out.mkdir(parents=True, exist_ok=True)
    x, y = load()
    tr, val, test = split(x, y)
    target = validate(pd.read_csv(args.input), x.columns) if args.input else x.loc[test]
    models, iso = fit(x, y, tr)
    train_anomaly = -iso.score_samples(x.loc[tr])
    cutoff = np.quantile(train_anomaly, .95)
    scores = target.copy()
    scores["anomaly"] = -iso.score_samples(target)
    scores["unusual"] = (scores.anomaly >= cutoff).astype(int)
    report = {"split": [[len(idx), int(y.loc[idx].sum())] for idx in (tr, val, test)],
              "cutoff": float(cutoff), "models": []}
    for j, model in enumerate(models):
        vs = model.predict_proba(x.loc[val])[:, 1].astype(float)
        # Highest hundredth retaining at least 80% recall on validation data.
        threshold = max(i/100 for i in range(101) if (vs[y.loc[val] == 1] >= i/100).mean() >= .8)
        pred = model.predict_proba(target)[:, 1].astype(float)
        scores[f"score{j}"] = pred
        scores[f"flag{j}"] = (pred >= threshold).astype(int)
        if args.input:
            continue
        imp = permutation_importance(model, x.loc[val], y.loc[val], scoring="average_precision",
                                     n_repeats=5, random_state=SEED)
        ranks = sorted(zip(x.columns, imp.importances_mean), key=lambda pair: -pair[1])
        report["models"].append(dict(name=NAMES[j], threshold=threshold, importance=ranks,
            validation=metrics(y.loc[val], vs, threshold), test=metrics(y.loc[test], pred, threshold)))
    if args.input:
        scores.to_csv(args.out/"screened.csv", index=False)
        return
    report["selected"] = int(np.argmax([m["validation"]["ap"] for m in report["models"]]))
    contributions = explain_xgb(models[2], target)
    (args.out/"shap.js").write_text("const SHAP=" + contributions.to_json(
        orient="index", double_precision=8) + ";", encoding="utf8")
    scores["actual"] = y.loc[test]
    scores.index.name = "id"
    scores.to_csv(args.out/"test.csv")
    x.loc[test[:5]].to_csv(args.out/"example.csv", index=False)
    data = json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False)
    (args.out/"metrics.json").write_text(data, encoding="utf8")
    report["rows"] = scores.reset_index().to_dict("records")
    js = json.dumps(report, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    (args.out/"results.js").write_text("const DATA="+js+";\n", encoding="utf8")
    print(report["split"], "selected", report["selected"], "unusual", scores.unusual.sum())
    for m in report["models"]:
        print(m["name"], m["threshold"], round(m["validation"]["ap"], 3), m["test"])


if __name__ == "__main__":
    main()
