import json
import unittest
import numpy as np
import pandas as pd
from run import ROOT, load, split, validate, metrics


class Audit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.x, cls.y = load()
        cls.tr, cls.val, cls.te = split(cls.x, cls.y)
        cls.s = pd.read_csv(ROOT/"test.csv", index_col="id")
        cls.r = json.loads((ROOT/"metrics.json").read_text(encoding="utf8"))

    def test_disjoint(self):
        self.assertEqual(sorted([*self.tr,*self.val,*self.te]), list(self.x.index))
        seen = set()
        for ids in (self.tr, self.val, self.te):
            features = set(self.x.loc[ids].itertuples(index=False, name=None))
            self.assertTrue(features.isdisjoint(seen))
            seen.update(features)

    def test_traceability(self):
        self.assertNotIn("class", self.x)
        self.assertEqual(set(self.te), set(self.s.index))
        np.testing.assert_array_equal(self.s.actual, self.y.loc[self.s.index])
        np.testing.assert_array_equal(self.s[self.x.columns], self.x.loc[self.s.index])

    def test_metrics(self):
        self.assertEqual(self.r["selected"], np.argmax([m["validation"]["ap"] for m in self.r["models"]]))
        for j,m in enumerate(self.r["models"]):
            self.assertGreaterEqual(m["validation"]["recall"], .80)
            s = self.s[f"score{j}"]
            self.assertTrue(s.between(0,1).all())
            np.testing.assert_array_equal(s>=m["threshold"], self.s[f"flag{j}"])
            for key, value in metrics(self.s.actual,s,m["threshold"]).items():
                self.assertAlmostEqual(value, m["test"][key])
        np.testing.assert_array_equal(self.s.anomaly>=self.r["cutoff"], self.s.unusual)

    def test_fields(self):
        sample = self.x.head()
        validate(sample, self.x.columns)
        for bad in [sample.assign(shift="Z"), sample.assign(label=1), sample.assign(gpuls=-1),
                    sample.assign(nbumps=1.5), sample.assign(energy=np.nan), sample.drop(columns="energy")]:
            with self.assertRaises(ValueError):
                validate(bad, self.x.columns)

    def test_ablation(self):
        q = pd.read_csv(ROOT/"comparison.csv")
        self.assertEqual(len(q),45)
        self.assertEqual(q[["model","features","fold"]].duplicated().sum(),0)
        self.assertTrue(q.ap.between(0,1).all())
        self.assertTrue((q.groupby(["model","features"]).n.sum()==2584).all())

    def test_dashboard(self):
        js = (ROOT/"results.js").read_text(encoding="utf8")
        data = json.loads(js.split("=",1)[1].strip().rstrip(";"))
        rows = pd.DataFrame(data.pop("rows")).set_index("id")
        self.assertEqual(self.r,data)
        pd.testing.assert_frame_equal(rows,self.s,check_dtype=False)


if __name__ == "__main__":
    unittest.main()
