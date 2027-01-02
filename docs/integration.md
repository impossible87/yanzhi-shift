# 模型、知识库与开发指南

首页地形插画由 `docs/relief.py` 生成，运行时直接加载 `web/relief.webp`。仅在需要重绘时使用 NumPy、SciPy 和 Pillow。

在项目根目录运行命令。

## 模型与工具

1. 打开「模型配置」。默认使用本地预计算数据和关键词匹配，无大模型调用。
2. 选择 DeepSeek，输入自己的 API Key，测试连接并获取 /models 列表。可手填账户可用的模型 ID，默认 deepseek-flash。其他兼容服务填写 Base URL，程序追加 /chat/completions，本机 Ollama 预设 http://127.0.0.1:11434/v1 。模型列表测试仅确认该端点可用，模型支持情况以实测为准。
3. 应用后提问「把当前阈值从 0.26 改成 0.25 会多报几条？」「解释 1738 的 XGBoost 负向贡献」。可在回答下方查看工具记录。若兼容接口不支持 tools，可关闭工具调用，此时仍提供当前班次和统计摘要。DeepSeek 请求关闭思考模式。配置参考 [DeepSeek 文档](https://api-docs.deepseek.com/)。
4. 对话提交当前样本和回测摘要、问题及最近两轮上下文。密钥仅在页面内存和本轮请求中使用，不保存到文件或浏览器存储。仅使用可信接口。外部模型可能按量收费，工具请求最多四轮，程序不自动重试。启动测试使用模拟服务，不需要付费密钥。
5. 报告由本地数据生成，不包含模型生成文本或密钥。网页和 MCP 共用相同的 Python 工具，网页通过本机 HTTP 调用，外部 MCP 客户端使用 stdio。

## 本地知识库与 RAG

内置 docs/knowledge/ 下的 24 篇导读、docs/guide.md、docs/experiments.md、docs/external-data.md、docs/screening.md 与 README.md。可在仓库根目录创建 knowledge 文件夹，放入有使用权的 UTF-8 TXT、Markdown 或文本 PDF。仅扫描该目录第一层，单文件上限 20 MB，PDF 最多前 300 页，纯文本前 50 万字符。扫描件请先 OCR。更新后重启。私有知识库和本地配置被忽略，切勿强制提交私有文件。

优先使用本机 Qwen3 Embedding 与字符 2–4 gram TF-IDF 混合检索，Ollama 不可用时退回关键词。PDF 和普通文本按 420 字、70 字重叠切分，跳过可识别的文末书目；内置导读按整篇索引。返回最多三份不同文件中的片段、文件名和可用页码。没有内置法规全文库，不核定现行法规。只在「AI 智能体 → 检索本地知识库」中检索不调用外部服务。要用检索增强问答，需同时启用工具和「启用 RAG，将检索摘录与来源发送给所选模型」。模型可能收到文件名和原文片段，请先确认资料可分享。MCP 客户端独立于网页开关，请自行限制其文档访问权限。

## 接入 MCP

将下列示例中的绝对路径换成本地路径，按客户端要求配置。无需在服务器配置密钥。可选 [班次复核 Skill](../skills/yanzhi-review/SKILL.md) 组织工作流。工具不会操作井下设备、任意执行命令或写入用户文件。

```json
{
  "mcpServers": {
    "yanzhi": {
      "command": "D:/projects/yanzhi-shift/.venv/Scripts/python.exe",
      "args": ["D:/projects/yanzhi-shift/src/tools_yz.py"]
    }
  }
}
```

| 工具 | 用途 |
| --- | --- |
| query_monitoring_data | 按编号查 18 项输入及真实标签 |
| detect_anomalies | 异常样本编号、数量与正例数 |
| predict_seismic_risk | 读取单条历史预测，模型 0 逻辑回归、1 随机森林、2 XGBoost |
| evaluate_threshold | 按阈值计算混淆矩阵、召回率、误报率等 |
| compare_models | 固定阈值测试与五折对照 |
| explain_prediction | XGBoost 原始对数几率贡献 |
| search_safety_knowledge | 本机文献检索 |
| generate_report | 汇总为结构化报告 |

只接受留出测试集的样本编号。新记录请走下文的离线 CSV 流程。网页的阈值调整不会更改模型或原始测试文件。

## 本地验证与素材

运行 `python -m unittest -v` 检查样本隔离、指标、TreeSHAP 回算、stdio 客户端、模拟模型工具循环及文档权限。run.py 会同时写出 shap.js。每条记录的基线与 18 个字段贡献之和经 sigmoid 后需与模型分数一致，容差 0.000002。局部贡献不是因果，也不适用于另外两个分类器。

设备资产 equipment.glb 来自岩知自建 Blender 设备库，含采煤机、滚筒、支架和输送槽。rig.webp 为场景预览。前端使用 Three.js 0.179.1，见 [MIT 许可](THREE-LICENSE.txt)。mine.js 是预打包产物，无运行时 CDN。可在开发环境中安装 three@0.179.1、gsap@3.13.0 和 esbuild@0.25.9，执行 `npx esbuild web/scene.js --bundle --minify --outfile=web/mine.js` 重建。
