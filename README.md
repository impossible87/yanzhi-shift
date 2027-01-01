# 岩知 YANZHI · 矿震风险分析平台

**一条漏报，能告诉我们什么？**

班次 **#1738** 的 XGBoost 分数是 **0.2576**，距离验证集选出的阈值 **0.26** 仅差 **0.0024**。模型没有提示复核，下一班却发生了高能矿震。如果把阈值降到 0.25，就能找回这条记录。代价是整批测试记录里又多了 **10 次误报**。

岩知把这个问题做成了可以反复操作的实验。从一条预测出发，检查特征贡献，比较三种模型，再回到论文和规程核对解释。独立的三维工作面用来观察综采设备的装配关系。

[快速启动](#快速启动)　·　[科研分析](#科研分析)　·　[三维矿山](#三维矿山)　·　[AI 智能体](#ai-智能体)　·　[本地 RAG](#带来源的本机问答)　·　[实验复现](docs/experiments.md)　·　[API 与 MCP](docs/integration.md)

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

## 科研分析

在首页选择 **降低 0.01 → 带入科研分析**，看 #1738 从漏报变为命中。再点一次「＋」，观察整批测试记录的结果如何变化。

![班次分数、阈值和 TreeSHAP 贡献联动](docs/analysis.png)

- **读单条记录**　橙色折线显示按编号排列的 33 条测试记录。悬停查看分数，点击切换班次。也可以聚焦图上的选中点，用方向键移动、回车选定。横轴不表示连续时间。
- **检查整批样本**　用滑杆或 ± 按钮调整筛查阈值。直方图对应全部 516 条测试记录，底部同步更新召回率、精确率、漏报和误报。
- **分清贡献与成因**　TreeSHAP 解释 XGBoost 对数几率的变化。橙色项推高分数，蓝色项拉低分数。切换到其他模型时，这张图仍只解释 XGBoost。

| 测试集 · 516 个班次 | 命中 | 漏报 | 误报 | 正确排除 |
| :--- | ---: | ---: | ---: | ---: |
| 阈值 0.26 · 验证集选定 | 24 | 10 | 228 | 254 |
| 阈值 0.25 · 事后试算 | 25 | 9 | 238 | 244 |

这组对照说明阈值变化的代价。用测试集试算无法证明新阈值在未来班次中表现更好。划分方法和完整指标见[实验记录](docs/experiments.md)。

### 为什么保留三种模型

[UCI Seismic-Bumps](https://doi.org/10.24432/C5W902) 有 2,584 条记录，其中 170 条为正例。按输入完全相同的记录分组后划分训练、验证和测试集。下面每行用各自的验证阈值，在相同的 **34 条正例和 482 条负例** 上计算。

| 模型 | 阈值 | 召回率 | 精确率 | 漏报 | 误报 | 测试 AP |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| 逻辑回归 | 0.26 | 82.4% | 8.5% | 6 | 301 | 0.1253 |
| 随机森林 | 0.19 | 64.7% | 9.4% | 12 | 213 | 0.1273 |
| XGBoost | 0.26 | 70.6% | 9.5% | 10 | 228 | 0.1175 |

逻辑回归比随机森林少漏报 6 次，同时多出 88 次误报。XGBoost 因验证集 AP 最高而成为默认展示模型，在留出集上它的 AP 反而最低。三者的精确率都低于 10%，复核工作量很大。可下载[逐条分数](data/test.csv)自行核算。

## 三维矿山

![综采工作面装配状态](docs/mine.png)

用 **拆解演示** 分开采煤机、液压支架、刮板输送机和截割滚筒。选择 **截割滚筒 → 单独查看 → 滚筒转动**，可以从侧面观察螺旋叶片、截齿座和截齿。点击「复位」返回初始视角。

| 拆解与合拢 | 截割滚筒近景 |
| --- | --- |
| <img src="docs/assembly.gif" width="430" alt="工作台实际拆解过程"> | <img src="docs/drum.png" width="430" alt="截割滚筒单独查看"> |

拖动旋转，滚轮或双指缩放。支持轴测、正视和俯视。启用系统「减少动态效果」时，视角与拆解直接切换，自动环视和滚筒动画隐藏。三维交互需要本地服务和 WebGL 2。

设备按教学用途建模，尺寸、转速和分离距离均为示意。模型与矿震预测相互独立，无法根据所选班次还原井下现场。

## AI 智能体

![从当前班次进入复核对话](docs/agent.png)

分析页选定的班次、模型和阈值会一起带入对话。默认本地模式无需密钥。

| 想核对的问题 | 操作 | 返回内容 |
| --- | --- | --- |
| 为什么漏掉 #1738？ | 解释 SHAP 贡献 | XGBoost 贡献排序与方向 |
| 少漏报一次要付出什么代价？ | 阈值降低 0.01 | 当前阈值与试算阈值的命中、漏报和误报数 |
| 哪个模型更适合优先减少漏报？ | 比较三个模型 → 展开阅读 | 固定验证阈值下的交互图表、混淆矩阵与五折结果 |
| 监测信号可能受哪些干扰？ | 本地知识库 → 搜索施工干扰 | 带来源的相关段落和适用范围 |

标准对比直接读取实验结果。其他问答可接入本地或远程模型，支持查看工具记录和引用原文。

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

三维交互和 Markdown 渲染的依赖均在本地打包，浏览时不需要访问 CDN。回答使用 [Marked](docs/marked-LICENSE.txt) 和 [DOMPurify](docs/dompurify-LICENSE.txt)。修改源码后可在项目根目录重建。

```sh
npm install --no-save --package-lock=false esbuild@0.25.9 three@0.179.1 gsap@3.13.0 marked@18.4.5 dompurify@3.5.3
npx esbuild web/scene.js --bundle --minify --outfile=web/mine.js
npx esbuild web/render-answer.js --bundle --minify --outfile=web/answers.js
```

### 重建三维模型

仓库已包含可直接加载的 [equipment.glb](web/equipment.glb)。[Blender 脚本](docs/equipment.py)生成五个原型并烘焙顶点遮蔽，浏览器按需装配重复的支架和槽体。要修改几何结构，可用 Blender 5.3 在仓库根目录执行以下命令，输出会覆盖现有 GLB。普通使用无需安装 Blender。

```sh
blender -b --factory-startup --python-exit-code 1 -P docs/equipment.py
```

## 数据来源与许可

Sikora, M. & Wrobel, L. (2010). [seismic-bumps](https://doi.org/10.24432/C5W902). UCI Machine Learning Repository. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[原始 ZIP](https://archive.ics.uci.edu/static/public/266/seismic+bumps.zip) 中的 data/seismic-bumps.arff 原样保留，含字段、作者与论文说明。SHA-256 为 `aabe512fab65b36d1dfb462650b75cfd8d99d8cc2723e8ecb4e6f5e1caccd5a7`。正例直接取 class=1（下一班发生高能矿震，数据说明为能量高于 10⁴ J）。示例与结果是筛选、编码、评分和汇总后的衍生数据。

原始研究：Sikora M., Wrobel L. Application of rule induction algorithms for analysis of data collected by seismic hazard monitoring systems in coal mines. Archives of Mining Sciences, 55(1), 2010, 91–114.
