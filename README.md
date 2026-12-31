# 岩知 · 矿山多源监测与风险分析工作台

用真实煤矿历史数据研究下一班高能矿震风险。能逐条复核漏报、比较阈值代价、查看 TreeSHAP 贡献，也能通过 DeepSeek 或本地模型调用分析工具，检索用户自己的论文。

**历史回测与教学用途。** 数据不含可靠时间戳、设备坐标、传感器故障标签或原始波形。画面中的采煤机是教学模型。不能据此确定震源、判断现场是否安全或调整实际报警。

![岩知工作台](workbench.png)

## 启动

下载并解压整个仓库。直接打开 index.html 可离线查看工作台、切换班次、规则问答、调节阈值和导出 Markdown 报告。静态模式显示设备预览图。打开 lab.html 查看全部回测、特征对照及 CSV 导出。

**完整模式** 需要 Python 3.12。Windows 首次运行在项目目录执行以下命令，之后双击 start.cmd。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe server.py --open
```

其他平台使用对应的 Python 解释器运行 server.py。服务器默认只监听 http://127.0.0.1:8765 ，可用 --port 另选端口。按 Ctrl+C 结束。使用支持 WebGL 2 的浏览器可拖动三维设备，不能加载时保留预览图。

## 模型与工具

1. 打开「模型配置」。默认使用本地预计算数据和关键词匹配，无大模型调用。
2. 选择 DeepSeek，输入自己的 API Key，测试连接并获取 /models 列表。可手填账户可用的模型 ID，默认 deepseek-flash。其他兼容服务填写 Base URL，程序追加 /chat/completions，本机 Ollama 预设 http://127.0.0.1:11434/v1 。模型列表测试仅确认该端点可用，模型支持情况以实测为准。
3. 应用后提问「把当前阈值从 0.26 改成 0.25 会多报几条？」「解释 1738 的 XGBoost 负向贡献」。可在回答下方查看工具记录。若兼容接口不支持 tools，可关闭工具调用，此时仍提供当前班次和统计摘要。DeepSeek 请求关闭思考模式。配置参考 [DeepSeek 文档](https://api-docs.deepseek.com/)。
4. 对话提交当前样本和回测摘要、问题及最近两轮上下文。密钥仅在页面内存和本轮请求中使用，不保存到文件或浏览器存储。仅使用可信接口。外部模型可能按量收费，工具请求最多四轮，程序不自动重试。启动测试使用模拟服务，不需要付费密钥。
5. 报告由本地数据生成，不包含模型生成文本或密钥。网页和 MCP 共用相同的 Python 工具，网页通过本机 HTTP 调用，外部 MCP 客户端使用 stdio。

## 本地知识库与 RAG

内置 guide.md 与 README.md。可在仓库根目录创建 knowledge 文件夹，放入有使用权的 UTF-8 TXT、Markdown 或文本 PDF。仅扫描该目录第一层，单文件上限 20 MB，PDF 最多前 300 页，纯文本前 50 万字符。扫描件请先 OCR。更新后重启。知识库和本地配置被忽略，切勿强制提交私有文件。

按字符 2–4 gram 的 TF-IDF 余弦相似度检索，每段最多 420 字，重叠 70 字，返回最多 3 段、文件名、PDF 页码或规范化字符位置。没有内置法规全文库，不核定现行法规。只在「知识库」中检索不调用外部服务。要用检索增强问答，需同时启用工具和「允许向该接口发送知识库检索摘录」。模型可能收到文件名和原文片段，请先确认资料可分享。MCP 客户端独立于网页开关，请自行限制其文档访问权限。

## 接入 MCP

将下列示例中的绝对路径换成本地路径，按客户端要求配置。无需在服务器配置密钥。可选 [班次复核 Skill](skills/yanzhi-review/SKILL.md) 组织工作流。工具不会操作井下设备、任意执行命令或写入用户文件。

```json
{
  "mcpServers": {
    "yanzhi": {
      "command": "D:/projects/yanzhi-shift/.venv/Scripts/python.exe",
      "args": ["D:/projects/yanzhi-shift/tools_yz.py"]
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

设备资产 equipment.glb 来自岩知自建 Blender 设备库，含采煤机、滚筒、支架和输送槽。rig.webp 为场景预览。前端使用 Three.js 0.179.1，见 [MIT 许可](THREE-LICENSE.txt)。mine.js 是预打包产物，无运行时 CDN。可在开发环境中安装 three@0.179.1 和 esbuild@0.25.9，执行 `npx esbuild scene.js --bundle --minify --outfile=mine.js` 重建。

## 原始数据与模型实验

上一班的矿震和地震声学监测记录，能否帮助筛查下一班的高能矿震？这个项目用波兰一座煤矿两个长壁工作面的公开数据，比较三种分类模型，并用孤立森林单独标记少见的监测组合。无需联网即可逐条核对测试样本。

**研究与教学原型。** 只做历史班次回测，没有接入矿井设备。分数未做概率校准，不提供报警、停产或人员调度依据。矿震标签不能替代伤亡事故、瓦斯突出或冲击地压事故标签。

## 一分钟演示

在工作台点击「模型回测」，或直接打开 lab.html。

1. 默认选择 XGBoost，留意测试记录 **#1738**。其分数为 0.257646，验证集确定的阈值为 0.26。实际下一班发生高能矿震，这条被漏掉了。
2. 将阈值调到 0.25。这个样本改为命中，整批提示由 252 增到 263，命中由 24 增到 25。代价是多出 10 个误报。这是事后敏感性演示，不能据此重新选阈值并宣布性能提升。
3. 在“逐班复核”筛选特征异常并导出。24 条罕见记录中只有 3 条的下一班发生高能矿震。罕见特征并不直接等于危险，更不能据此认定传感器损坏。

![回测页面与逐班记录](preview.png)

## 实验方法

- 正例占 170/2584（6.58%）。按全部 18 个输入值构造分组，完全相同的记录不会跨组。StratifiedGroupKFold 分五折，随机种子 42。前三折训练（1551/102 正例），第四折验证（517/34），第五折测试（516/34）。编号从 ARFF 数据区首条开始计 1，不是时间。
- 类别特征独热编码，数值标准化，仅在训练集拟合。逻辑回归和随机森林用平衡类别权重，XGBoost 按训练负正样本比加权。采用验证集平均精确率（AP）选模型。各模型从 0 至 1 每隔 0.01 搜索，在验证集召回率至少 80% 的候选中选最高阈值。80% 是实验设定。特征重要性为验证集按列打乱 5 次的平均 AP 降幅。
- 孤立森林仅拟合训练特征，取负 score_samples，训练集第 95 百分位及以上标为异常。数据没有设备故障真值，无法评价故障识别准确率。
- 公开数据没有可靠时间戳或逐条工作面编号，历史统计窗口可能重叠，随机分组不能证明对未来班次或新矿区的泛化能力。部分输入已含既有评估等级。进一步验证需要按时间隔离的原始记录、测点标识和独立矿区数据。

## 单次留出测试

| 模型 | 验证 AP | 测试 AP | 阈值 | 命中 | 漏报 | 误报 | 正确排除 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 逻辑回归 | 0.172 | 0.125 | 0.26 | 28 | 6 | 301 | 181 |
| 随机森林 | 0.225 | 0.127 | 0.19 | 22 | 12 | 213 | 269 |
| XGBoost | 0.233 | 0.118 | 0.26 | 24 | 10 | 228 | 254 |

默认模型 XGBoost 在验证集上 AP 最高，测试集上却低于另外两种。它在测试集上的召回率为 70.6%，精确率仅 9.5%，误报率为 228/482（47.3%）。每个漏报就影响约 2.94 个百分点的召回率。完整结果见 [指标](metrics.json) 和 [逐条分数](test.csv)。

## 加入第二类信号的效果

另做探索性五折对照，每次四折训练、一折评估。三组均保留 shift。矿震组用 seismic、全部 nbumps 字段、energy、maxenergy；地震声学组用 seismoacoustic、ghazard、genergy、gpuls、gdenergy、gdpuls。组合组使用全部输入。保持原分组，按折等权平均，不用这些结果重新调参。

| 五折平均 AP ± 样本标准差 | 矿震 | 地震声学 | 两类合并 |
|---|---:|---:|---:|
| 逻辑回归 | .200 ± .083 | .176 ± .052 | .222 ± .071 |
| 随机森林 | .172 ± .047 | .233 ± .080 | .219 ± .058 |
| XGBoost | .181 ± .062 | .213 ± .050 | .213 ± .056 |

逻辑回归组合后平均 AP 较高，随机森林仅用地震声学信号时表现更好。各折波动明显，不支持“多源合并一定更优”的结论。[查看 45 条折级结果](comparison.csv)

## 本地复现

在 Python 3.12 环境中运行。以下为 Windows PowerShell 示例。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe run.py
.\.venv\Scripts\python.exe compare.py
.\.venv\Scripts\python.exe -m unittest -v
.\.venv\Scripts\python.exe run.py --input example.csv --out local
```

最后一条命令重新训练同一组模型，读取 18 列无标签 CSV，生成 local/screened.csv。example.csv 来自测试集前五行，仅用于演示格式。请保持原字段、单位和统计窗口。score0/1/2 与 flag0/1/2 依次对应逻辑回归、随机森林和 XGBoost，flag 使用固定验证阈值。unusual 是独立的异常标记。回测页只读预计算结果，不上传文件。导出表的 result 列对应界面当前阈值，flag 列仍对应原始验证阈值。

## 数据来源与许可

Sikora, M. & Wrobel, L. (2010). [seismic-bumps](https://doi.org/10.24432/C5W902). UCI Machine Learning Repository. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[原始 ZIP](https://archive.ics.uci.edu/static/public/266/seismic+bumps.zip) 中的 seismic-bumps.arff 原样保留，含字段、作者与论文说明。SHA-256 为 `aabe512fab65b36d1dfb462650b75cfd8d99d8cc2723e8ecb4e6f5e1caccd5a7`。正例直接取 class=1（下一班发生高能矿震，数据说明为能量高于 10⁴ J）。示例与结果是筛选、编码、评分和汇总后的衍生数据。

原始研究：Sikora M., Wrobel L. Application of rule induction algorithms for analysis of data collected by seismic hazard monitoring systems in coal mines. Archives of Mining Sciences, 55(1), 2010, 91–114.
