import unittest
import numpy as np
import pandas as pd

import screening as study


class ScreeningTests(unittest.TestCase):
    def test_no_repeated_inputs_cross_folds_or_touch_historical_test(self):
        x, y = study.load()
        train, val, old = study.split(x, y)
        dev = train.union(val)
        groups = pd.util.hash_pandas_object(x, index=False)
        self.assertFalse(set(groups[dev]) & set(groups[old]))
        seen = []
        for _, _, tr, va, te in study.partitions(x.loc[dev], y.loc[dev]):
            self.assertEqual(set(tr) | set(va) | set(te), set(dev))
            for left, right in [(tr, va), (tr, te), (va, te)]:
                self.assertFalse(set(groups[left]) & set(groups[right]))
            seen.extend(te)
        self.assertTrue((pd.Series(seen).value_counts() == len(study.REPEATS)).all())

    def test_cutoff_includes_equal_scores_and_ignores_negative_rows(self):
        self.assertEqual(study.cutoff([1,1,0], np.array([.26,.55,.95])), .26)
        with self.assertRaises(ValueError):
            study.cutoff([0], np.array([.55]))

    def test_rerank_preserves_flags_and_resolves_ties(self):
        scores = np.array([.1, .26, .5, .6, .01])
        order, first = study.rerank(scores, np.array([1., .9, .8, .9, .99]), .26)
        np.testing.assert_array_equal(order, [1,3,2])
        np.testing.assert_array_equal(first, [1])
        order, first = study.rerank(scores, scores, .99)
        self.assertEqual(len(order)+len(first), 0)

    def test_historical_workload(self):
        table = pd.read_csv(study.ROOT/'test.csv')
        s = table.score2.to_numpy()
        order, first = study.rerank(s, s, .26)
        actual = table.actual.to_numpy()
        self.assertEqual((len(order), int(actual[order].sum())), (252,24))
        self.assertEqual((len(first), int(actual[first].sum())), (103,12))
