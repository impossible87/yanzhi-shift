# 岩知 YANZHI　·　矿震风险分析平台

**如果把筛查阈值从 0.26 降到 0.25，能少漏掉几次高能矿震？又会多出多少误报？**

在 UCI Seismic-Bumps 的 516 条留出记录中，XGBoost **少漏报 1 次，多误报 10 次**。岩知把这笔代价放到首页，让你从一条班次记录走到模型解释，再用带出处的知识库核对相关研究。

[快速启动](#快速启动)　·　[一分钟演示](#一分钟演示)　·　[本机 RAG](#带来源的本机问答)　·　[实验与复现](docs/experiments.md)　·　[DeepSeek 与 MCP](docs/integration.md)　·　[数据来源](#数据来源与许可)

![岩知首页与合成地形图](docs/home.png)

> **研究边界**　数据没有震源坐标和连续时间戳。首页地形和光点为合成示意图，不对应实际矿区或震源。三维设备用于教学展示，模型分数未经概率校准。历史回测不能用于现场报警或生产决策。

## 快速启动

**离线浏览**　下载并解压完整仓库，打开 `web/index.html`。无需 API Key 即可查看预测、调节阈值、使用规则问答、导出报告。三维设备显示为静态预览图。

**完整工作台**　使用 Python 3.12 在仓库根目录创建环境。Windows 下执行

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\start.cmd
```

以后双击 `start.cmd` 即可。其他平台在安装依赖后运行 `python src/server.py --open`。默认地址为 [127.0.0.1:8765](http://127.0.0.1:8765/)，用 Ctrl+C 停止服务。

右上角的 **模型配置** 可接入 DeepSeek、Ollama 或兼容接口。密钥仅在当前页面使用，刷新后清除。默认关闭向模型发送知识库摘录的权限。外部接口可能收费。

## 一分钟演示

1. **试算一次漏报。** 首页选中班次 **#1738** 的 0.26 与 0.25 两个阈值。该班次的 XGBoost 分数约为 0.2576，下一班实际发生高能矿震。切换后，判定会从漏报变为命中。
2. **检查整批记录。** 点击「带入科研分析」。用滑杆或 ± 按钮微调阈值，查看误报和漏报相对验证阈值的变化。右侧的 TreeSHAP 解释只对应 XGBoost。
3. **比较三种模型。** 点击「向岩知助手提问」→「比较三个模型」。切换召回率、误报率或精确率，点击「展开阅读」查看完整指标与五折结果。标准对比直接读取实验数据，不依赖生成模型。

| 测试集 · 516 个班次 | 命中 | 漏报 | 误报 | 正确排除 |
| :--- | ---: | ---: | ---: | ---: |
| 阈值 0.26 · 验证集选定 | 24 | 10 | 228 | 254 |
| 阈值 0.25 · 事后试算 | 25 | 9 | 238 | 244 |

这组对照说明阈值变化的代价。用测试集试算无法证明新阈值在未来班次中表现更好。划分方法和完整指标见[实验记录](docs/experiments.md)。

![从首页带入 0.25，查看班次判断、特征贡献与误报变化](docs/analysis.png)

| 模型对照 | 三维拆解 |
| :--- | :--- |
| ![班次与三模型交互图](docs/agent.png) | ![分离采煤机、滚筒、液压支架和刮板输送机](docs/mine.png) |
| 逻辑回归比随机森林少漏报 6 次、多误报 88 次。各模型采用自己的验证阈值。 | 启动服务后使用支持 WebGL 2 的浏览器，拖动旋转设备、调节拆解进度，点选部件查看近景。拆解距离仅用于示意。 |

## 带来源的本机问答

在「AI 智能体 → 本地知识库」试搜 **施工干扰与煤岩破裂**。展开结果查看方法、适用范围与原始出处。支持阅读 [8 篇资料导读](docs/knowledge/)、项目手册，以及自行添加的文本资料。

![公开资料库检索示例](docs/library.png)

| 使用方式 | 准备工作 | 如何使用 |
| --- | --- | --- |
| 关键词检索 | 启动 Python 服务 | 本地分析返回规则结果或资料摘录 |
| 混合检索 | 启动 Ollama，运行 `ollama pull qwen3-embedding:0.6b` | 查询时自动结合向量与 TF-IDF，知识库窗口显示实际检索模式 |
| 本地生成 | 再运行 `ollama pull qwen3.5:9b` | 点击「启用问答」，在回答中点引用编号可查看证据 |
| DeepSeek 等兼容接口 | 在「模型配置」输入模型和密钥 | 允许工具调用并勾选 RAG 后，检索摘录和来源才会发给该模型 |

个人资料放入根目录 `knowledge/`，支持 UTF-8 Markdown、TXT 和文本 PDF。重启服务后，下次查询更新本地向量缓存。私有资料和 `local/` 缓存已被 Git 忽略。扫描件请自行先做 OCR。模型回答仍需核对原始资料，法规导读不代替适用版本的条文。

## 数据与工具如何连接

```text
UCI 班次记录 ──→ 分组划分与训练 ──→ 留出集分数、TreeSHAP、五折对照
                                     │
                  ┌──────────────────┴────────────────┐
                  ↓                                   ↓
            浏览器本地计算                      Python 只读工具 ← 混合检索 ← 文献与导读
            图表与阈值复核                       ├─ HTTP → 网页智能体
            CSV 与报告导出                       └─ stdio → MCP 客户端
```

- [web/](web/)　首页、科研分析、Three.js 设备交互、智能体与独立回测页。
- [src/](src/)　训练与比较脚本、本机 API 和八个只读工具。
- [data/](data/)　公开原始数据、分数与复现实验所需的文件。
- [tests/](tests/)　运行 `python -m unittest -v` 检查数据隔离、预测解释、工具调用与文档权限。
- [skills/](skills/yanzhi-review/SKILL.md)　供支持 Skill 的客户端使用的班次复核流程。
- [docs/](docs/)　[方法手册](docs/guide.md)、[服务配置](docs/integration.md)、[实验记录](docs/experiments.md)和 [Three.js 许可](docs/THREE-LICENSE.txt)。

### 前端资源

三维交互和安全渲染的依赖均在本地打包，浏览时不需要访问 CDN。回答使用 [Marked](docs/marked-LICENSE.txt) 和 [DOMPurify](docs/dompurify-LICENSE.txt)。修改源码后可在项目根目录重建。

```sh
npm install --no-save --package-lock=false esbuild@0.25.9 three@0.179.1 gsap@3.13.0 marked@18.4.5 dompurify@3.5.3
npx esbuild web/scene.js --bundle --minify --outfile=web/mine.js
npx esbuild web/render-answer.js --bundle --minify --outfile=web/answers.js
```

## 数据来源与许可

Sikora, M. & Wrobel, L. (2010). [seismic-bumps](https://doi.org/10.24432/C5W902). UCI Machine Learning Repository. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[原始 ZIP](https://archive.ics.uci.edu/static/public/266/seismic+bumps.zip) 中的 data/seismic-bumps.arff 原样保留，含字段、作者与论文说明。SHA-256 为 `aabe512fab65b36d1dfb462650b75cfd8d99d8cc2723e8ecb4e6f5e1caccd5a7`。正例直接取 class=1（下一班发生高能矿震，数据说明为能量高于 10⁴ J）。示例与结果是筛选、编码、评分和汇总后的衍生数据。

原始研究：Sikora M., Wrobel L. Application of rule induction algorithms for analysis of data collected by seismic hazard monitoring systems in coal mines. Archives of Mining Sciences, 55(1), 2010, 91–114.
