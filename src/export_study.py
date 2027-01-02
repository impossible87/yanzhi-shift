"""Export only derived experimental results for the local and offline views."""
import json
import pandas as pd
from elk_creek import OUT, ROOT


def build():
    entries = {}
    metrics = pd.read_csv(OUT / 'metrics.csv')
    for energy in (10000, 1000000):
        scores = pd.read_csv(OUT / f'scores_{energy}.csv')
        rows = metrics[metrics.energy == energy].set_index('model')
        for k, row in rows.iterrows():
            pred = scores[k] >= row.threshold
            assert int(pred.sum()) == row.tp + row.fp
            assert scores.actual[pred].sum() == row.tp
        entries[energy] = {
            'thresholds': rows.threshold.to_dict(),
            'ap': rows.ap.to_dict(),
            'windows': [[s[:13], y, int(last), lr, xgb] for s,y,last,lr,xgb in
                        scores[['window_start_utc','actual','last','logistic','xgb']].itertuples(index=False)]
        }
    entries['transfer'] = pd.read_csv(OUT/'transfer.csv').to_dict('records')
    return entries


if __name__ == '__main__':
    data = json.dumps(build(), allow_nan=False, separators=(',', ':'))
    (ROOT/'study.js').write_text('const STUDY='+data+';\n', encoding='utf8')
