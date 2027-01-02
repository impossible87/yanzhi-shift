import unittest
import pandas as pd

from elk_creek import merge_catalogs, valid_events, samples
from elk_transfer import common_features


class ElkCreekTests(unittest.TestCase):
    def test_no_parallel_catalog_duplication(self):
        t = pd.date_range('2012-12-01 23:00', periods=10, freq='h', tz='UTC')
        ims = pd.DataFrame({'time': t, 'source': 'ims'})
        rock = pd.DataFrame({'time': t[8:], 'source': 'rocksigma'})
        # Put the start of the preferred catalog ahead of the gap.
        rock.loc[2] = [t[0], 'rocksigma']
        d = merge_catalogs(ims, rock)
        self.assertEqual(d.time.tolist(), list(t))
        self.assertEqual((d.source=='ims').sum(), 7)
        with self.assertRaises(ValueError):
            merge_catalogs(ims, pd.concat([rock, ims.iloc[[1]]]))

    def test_quality_and_domain(self):
        d = pd.DataFrame(dict(source=['ims','ims','rocksigma','rocksigma','rocksigma'],
                              tag=['Manual','Auto','e','n','e'], error=[29,30,79,30,30],
                              x=[10000]*4+[100], y=5500, z=1600, energy=1e4))
        self.assertEqual(valid_events(d).index.tolist(), [0,2])

    def test_history_and_energy_boundary(self):
        t = pd.date_range('2020-01-01', periods=9, freq='8h', tz='UTC')
        energy = [100,900,1000,10000,10001,1000,1,500,1000000]
        w = pd.DataFrame(dict(raw=1, size=1, sum=energy, max=energy), index=t)
        events = pd.DataFrame(dict(time=t, energy=energy))
        x, y = samples(w,10000)
        self.assertEqual(y.iloc[:2].tolist(), [0,1])
        common, cy = common_features(events,w)
        pd.testing.assert_series_equal(cy,y)
        self.assertEqual(common.iloc[0].nbumps3, 1)
        self.assertEqual(common.iloc[1].nbumps4, 1)
        self.assertEqual(common.iloc[1].maxenergy, 10000)
        w.loc[t[4],'max'] = 0
        pd.testing.assert_series_equal(x.loc[t[4]], samples(w,10000)[0].loc[t[4]])
        w.loc[t[4],'raw'] = 0
        self.assertEqual(samples(w,10000)[0].index.tolist(), [t[3],t[8]])
