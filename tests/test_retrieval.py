import unittest
from unittest.mock import patch
import json

import retrieval
import server
import tools_yz as yz


class RetrievalTests(unittest.TestCase):
    def test_reference_metadata(self):
        notes = list(retrieval.notes())
        self.assertGreaterEqual(len(notes), 24)
        self.assertTrue(all(d['url'].startswith('https://') and d['text'] for d in notes))

    def test_exact_title_with_weak_embedding(self):
        import numpy as np
        from sklearn.feature_extraction.text import TfidfVectorizer

        docs = list(retrieval.notes())
        tfidf = TfidfVectorizer(analyzer="char", ngram_range=(2, 4))
        library = docs, tfidf, tfidf.fit_transform(list(map(retrieval.describe, docs)))
        with patch.object(
            retrieval, "index", return_value=np.tile([0.0, 1.0], (len(docs), 1))
        ), patch.object(retrieval, "embed", return_value=np.array([[1.0, 0.0]])):
            hits = retrieval.retrieve("数据泄漏", library)
            self.assertEqual([h["source"] for h in hits], ["20-数据泄漏.md"])
            self.assertEqual(retrieval.retrieve("红外图像配准", library), [])

    def test_offline(self):
        with patch.object(retrieval, 'index', side_effect=OSError):
            hits = yz.search_safety_knowledge("施工干扰与煤岩破裂")
            self.assertEqual(hits[0]["method"], "TF-IDF")
            self.assertTrue(any("小波" in h['text'] for h in hits))
            self.assertEqual(yz.search_safety_knowledge("   "), [])

    def test_hybrid_prefers_evidence_to_readme_example(self):
        docs=[dict(source='README.md',text='query'),dict(source='paper.md',text='evidence')]
        from sklearn.feature_extraction.text import TfidfVectorizer
        tfidf=TfidfVectorizer()
        library=(docs,tfidf,tfidf.fit_transform([d['text'] for d in docs]))
        np=retrieval.np
        with patch.object(retrieval,'index',return_value=np.array([[1.,0.],[.9,.436]])), \
             patch.object(retrieval,'embed',return_value=np.array([[1.,0.]])):
            hits=retrieval.retrieve('query',library)
            self.assertEqual(hits[0]['source'],'paper.md')

    def test_research_separate_from_test_set(self):
        note = next(retrieval.notes())
        with patch.dict(yz.TOOLS,search_safety_knowledge=lambda query:[note]):
            with patch.object(server,'remote',return_value={'choices':[{'message':{'content':'研究结论 [1]'}}]}) as model:
                result = server.ask({'config':{'share':True,'model':'mock'},'question':'根据资料，如何区分施工干扰？标注资料编号','context':{'sample_id':1738}})
                sent = model.call_args.args[2]
                self.assertNotIn('tools',sent)
                self.assertNotIn('回测',json.loads(sent['messages'][-1]['content']))
                self.assertEqual(result['sources'],[note])
                self.assertEqual(result['steps'],['search_safety_knowledge'])

    def test_out_of_range_citation(self):
        with patch.dict(yz.TOOLS,search_safety_knowledge=lambda query:[next(retrieval.notes())]):
            with patch.object(server,'remote',return_value={'choices':[{'message':{'content':'无依据 [9]'}}]}):
                result = server.ask({'config':{'share':True,'model':'mock'},'question':'论文说了什么','context':{'sample_id':1738}})
                self.assertIn('未通过核对', result['answer'])

    def test_comparison_uses_frozen_values(self):
        with patch.object(server,'remote',return_value={'choices':[{'message':{'content':'对照'}}]}) as model:
            result=server.ask({'config':{'model':'mock'},'question':'比较三个模型','context':{'sample_id':1738}})
            model.assert_not_called()
            self.assertIn('逻辑回归',result['answer'])
            self.assertIn('82.4%',result['answer'])
            self.assertEqual(result['kind'],'comparison')
            result=server.ask({'config':{'model':'mock'},'question':'哪个模型的召回率最高','context':{'sample_id':1738}})
            payload=json.loads(model.call_args.args[2]['messages'][-1]['content'])
            self.assertEqual(payload['各模型验证阈值与实测'], yz.compare_models())
            self.assertNotIn('检索证据',payload)
            self.assertIn('compare_models',result['steps'])
