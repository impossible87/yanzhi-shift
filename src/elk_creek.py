"""Independent, chronological Elk Creek catalog backtest. No UCI training rows."""
import argparse
import hashlib
from pathlib import Path
import json

import httpx
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from xgboost import XGBClassifier

from run import ROOT, metrics
from screening import cutoff

REV = 'e29080051f5290a7cb612c428ed07b97ff02ea43'
REPO = 'niosh-mining/elkcreek'
BASE = ROOT.parent / 'local' / 'extra'
FOLDER = BASE / 'elk'
OUT = BASE / 'backtest'


def files(download):
    tree = BASE / 'elk.json'
    FOLDER.mkdir(exist_ok=True, parents=True)
    if download and not tree.exists():
        response = httpx.get(f'https://api.github.com/repos/{REPO}/git/trees/{REV}?recursive=1', timeout=45)
        tree.write_bytes(response.raise_for_status().content)
    info = json.loads(tree.read_bytes())
    if info['sha'] != REV or info.get('truncated'):
        raise ValueError('Expected complete pinned Elk Creek file manifest')
    items = [i for i in info['tree'] if i['path'].endswith(('_ims.parquet', '_rocksigma.parquet'))]
    if len(items) != 74:
        raise ValueError('Incomplete list of monthly files')
    for item in items:
        name = item['path']
        path = FOLDER / Path(name).name
        if download and not path.exists():
            url = f'https://raw.githubusercontent.com/{REPO}/{REV}/{name}'
            content = httpx.get(url, timeout=120, follow_redirects=True).raise_for_status().content
        else:
            content = path.read_bytes()
        blob = b'blob ' + str(len(content)).encode() + b'\0' + content
        if len(content) != item['size'] or hashlib.sha1(blob).hexdigest() != item['sha']:
            raise ValueError(f'Corrupt file: {path.name}')
        if not path.exists():
            path.write_bytes(content)
        yield path


def read(paths, kind):
    cols = ['Date', 'Location X', 'Location Y', 'Location Z']
    if kind == 'ims':
        cols += ['Energy Total', 'Location Residual', 'Imported Tag']
    else:
        cols += ['totalRadiatedEnergy', 'Location Error', 'Classification Tag']
    d = pd.concat([pd.read_parquet(f, columns=cols) for f in paths
                   if f.stem.endswith('_' + kind)], ignore_index=True)
    d.columns = ['time', 'x', 'y', 'z', 'energy', 'error', 'tag']
    d['time'] = pd.to_datetime(d.time, format='mixed', errors='raise', utc=True)
    d['source'] = kind
    return d


def merge_catalogs(ims, rock):
    # Primary processing follows the study. Never double count parallel catalogs.
    start = pd.Timestamp('2012-12-02', tz='UTC')
    gap = ims.time.between(start, start + pd.Timedelta(hours=7), inclusive='left')
    if rock.time.between(start, start + pd.Timedelta(hours=7), inclusive='left').any():
        raise ValueError('The published processing gap has changed')
    supplement = ims[(ims.time < rock.time.min()) | gap]
    return pd.concat([rock, supplement], ignore_index=True).sort_values('time')


def valid_events(d):
    quality = (((d.source == 'ims') & d.tag.isin(['Auto','Manual']) & (d.error < 30)) |
               ((d.source == 'rocksigma') & (d.tag == 'e') & (d.error < 80)))
    # Do not use the paper's special inclusion of a known damaging event.
    return d[quality & d.x.between(9800,12800) & d.y.between(4200,6500)
             & d.z.between(1400,2100) & np.isfinite(d.energy) & (d.energy > 0)]


def windows(raw, clean):
    grid = raw.set_index('time').resample('8h').size().iloc[1:-1].rename('raw')
    events = clean.set_index('time').energy.resample('8h').agg(['size','sum','max'])
    w = grid.to_frame().join(events).fillna(0)
    w['size'] = w['size'].astype(int)
    w.index.name = 'window_start_utc'
    # Empty raw bins are uncertain, including when constructing the history.
    return w


def samples(w, energy):
    a = w[['size','sum','max']].copy()
    a['large'] = (a['max'] > energy).astype(int)
    history = pd.concat([a.shift(i).add_suffix(f'_lag{i}') for i in (1,2,3)], axis=1)
    keep = w.raw.gt(0).rolling(4).sum().eq(4)
    return np.log1p(history[keep]), a.large[keep]


def backtest(x, y, energy):
    n = len(y)
    a, b = int(n*.6), int(n*.8)
    tr, val, test = slice(0,a), slice(a,b), slice(b,None)
    scores = pd.DataFrame({'actual': y.iloc[test]})
    rows = []
    print('Cutoff', energy, [(len(y.iloc[s]), int(y.iloc[s].sum()), str(y.index[s][0]),
                               str(y.index[s][-1])) for s in (tr,val,test)])
    models = {
        'always': None, 'last': None,
        'logistic': make_pipeline(StandardScaler(), LogisticRegression(C=1, class_weight='balanced')),
        'xgb': XGBClassifier(n_estimators=90, learning_rate=.05, max_depth=2, random_state=42,
                             scale_pos_weight=(a-y.iloc[tr].sum())/y.iloc[tr].sum(), n_jobs=1)
    }
    for name, model in models.items():
        if model is None:
            s = np.ones(n) if name == 'always' else (x.large_lag1.to_numpy()>0).astype(float)
            t = .5
        else:
            model.fit(x.iloc[tr], y.iloc[tr])
            s = model.predict_proba(x)[:,1].astype(float)
            t = cutoff(y.iloc[val], s[val], goal=.8)
        scores[name] = s[test]
        rows.append(dict(energy=energy, model=name, threshold=t, n=len(scores),
                         **metrics(y.iloc[test], s[test], t)))
    scores.to_csv(OUT / f'scores_{energy}.csv')
    return rows


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--download', action='store_true')
    paths = list(files(p.parse_args().download))
    ims, rock = read(paths,'ims'), read(paths,'rocksigma')
    d = merge_catalogs(ims,rock)
    events = valid_events(d)
    OUT.mkdir(exist_ok=True, parents=True)
    print('IMS, RockSigma, combined, clean, unique timestamps:',len(ims),len(rock),len(d),
          len(events),events.time.nunique())
    print(events.groupby('source').energy.agg(['size','max',lambda e:(e>10000).sum()]))
    events.to_parquet(OUT/'events.parquet', index=False)
    w = windows(d,events)
    print('Windows, unknown:',len(w),w.raw.eq(0).sum())
    w.to_csv(OUT/'windows.csv')
    result = []
    for e in (10000, 1000000):
        x, y = samples(w, e)
        result.extend(backtest(x, y, e))
    summary = pd.DataFrame(result)
    summary.to_csv(OUT/'metrics.csv',index=False)
    print(summary.round(4).to_string(index=False))


if __name__ == '__main__':
    main()
