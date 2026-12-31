"""Exploratory paired feature-group comparison, independent of dashboard selection."""
import pandas as pd
from run import ROOT, NAMES, load, folds_of, fit, average_precision_score

SEISMIC = ["seismic", "energy", "maxenergy"]
ACOUSTIC = ["seismoacoustic", "ghazard", "genergy", "gpuls", "gdenergy", "gdpuls"]


def compare():
    x, y = load()
    seismic = SEISMIC + [c for c in x if c.startswith("nbumps")]
    settings = {"seismic": seismic, "seismoacoustic": ACOUSTIC, "combined": seismic+ACOUSTIC}
    rows = []
    for i, hold in enumerate(folds_of(x, y)):
        train = x.index.difference(hold)
        for name, fields in settings.items():
            # Preserve column ordering and shift context in every arm.
            subset = x[[c for c in x if c in fields or c == "shift"]]
            for label, model in zip(NAMES, fit(subset, y, train, anomaly=False)):
                score = model.predict_proba(subset.loc[hold])[:, 1]
                rows.append([i+1, label, name, len(hold), int(y.loc[hold].sum()),
                             average_precision_score(y.loc[hold], score)])
    return pd.DataFrame(rows, columns=["fold", "model", "features", "n", "positive", "ap"])


if __name__ == "__main__":
    results = compare()
    results.to_csv(ROOT/"comparison.csv", index=False)
    summary = results.groupby(["model", "features"]).ap.mean().unstack()
    (ROOT/"comparison.js").write_text("const MEANS="+summary.to_json(orient="index", force_ascii=False)+";\n", encoding="utf8")
    print(results.groupby(["model", "features"]).ap.agg(["mean", "std"]))

