"""Exercise the actual stdio transport and API agent without accessing a paid model."""
import asyncio
import json
import math
import sys
import unittest
from unittest.mock import patch

from mcp import ClientSession, StdioServerParameters
from mcp.client.stdio import stdio_client
import server
import tools_yz as yz


class Tools(unittest.TestCase):
    def test_native_shap(self):
        for sample in yz.INDEX:
            e = yz.explain_prediction(sample)
            self.assertEqual(len(e["log_odds_contributions"]), 18)
            self.assertAlmostEqual(1/(1+math.exp(-e["margin"])), e["score"], delta=2e-6)

    def test_evaluation(self):
        self.assertEqual(yz.evaluate_threshold()["fn"],10)
        self.assertEqual(yz.evaluate_threshold(2,.25)["fp"],238)
        self.assertEqual(yz.detect_anomalies()["count"],24)
        self.assertEqual(yz.query_monitoring_data(1738)["actual"],1)
        self.assertEqual(len(yz.compare_models()),3)
        self.assertEqual(yz.evaluate_threshold(1,1)["precision"],None)

    def test_knowledge(self):
        self.assertIn("误报率", yz.search_safety_knowledge("误报率")[0]["text"])

    def test_transport(self):
        async def exercise():
            cfg = StdioServerParameters(command=sys.executable,args=[str(yz.ROOT/"src/tools_yz.py")])
            async with stdio_client(cfg) as streams:
                async with ClientSession(*streams) as session:
                    await session.initialize()
                    listing = await session.list_tools()
                    self.assertEqual(set(t.name for t in listing.tools),set(yz.TOOLS))
                    for t in listing.tools:
                        args = {}
                        if "sample_id" in t.inputSchema["properties"]:
                            args["sample_id"] = 1738
                        if "query" in t.inputSchema["properties"]:
                            args["query"] = "误报率"
                        response = await session.call_tool(t.name, args)
                        self.assertFalse(response.isError, t.name)
                        self.assertTrue(response.content)
        asyncio.run(exercise())

    def test_agent(self):
        calls = []
        def fake(config, endpoint, payload):
            calls.append(endpoint)
            if len(calls)==1:
                msg = {"role":"assistant","tool_calls":[{"id":"eval","type":"function",
                    "function":{"name":"evaluate_threshold","arguments":'{"threshold":0.25}'}}]}
            else:
                tool = payload["messages"][-1]
                self.assertEqual(json.loads(tool["content"])["fp"],238)
                msg = {"content":"238"}
            return {"choices":[{"message":msg}]}
        with patch.object(server, "remote", fake):
            answer = server.ask({"config":{"model":"mock"},"question":"test","context":{"sample_id":1738}})
            self.assertEqual(answer["answer"], "238")
            self.assertIn("evaluate_threshold",answer["steps"])

    def test_no_document_sharing(self):
        msg={"tool_calls":[{"id":"a","function":{"name":"search_safety_knowledge","arguments":"{}"}}]}
        with patch.object(server,"remote",return_value={"choices":[{"message":msg}]}):
            with self.assertRaises(server.Notice):
                server.ask({"config":{"model":"mock"},"question":"x","context":{"sample_id":1738}})

    def test_url(self):
        for base in ("file:///etc","http://example.com","https://a@b","https://example.com?x=1"):
            with self.assertRaises(server.Notice):
                server.remote({"base":base},"models")
