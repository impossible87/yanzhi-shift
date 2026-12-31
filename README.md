# 岩知 YANZHI　·　矿震风险分析平台

**如果把筛查阈值从 0.26 降到 0.25，能少漏掉几次高能矿震？又会多出多少误报？**

岩知用波兰煤矿的真实历史班次记录，把模型分数、特征贡献和实际结果放在一起。你可以自己调节阈值，也可以让智能体调用只读工具核对结果。

[快速启动](#快速启动)　·　[一分钟演示](#一分钟演示)　·　[实验与复现](docs/experiments.md)　·　[DeepSeek 与 MCP](docs/integration.md)　·　[数据来源](#数据来源与许可)

![岩知首页与三维综采设备](docs/home.png)

> **研究边界**　数据没有震源坐标和连续时间戳。三维设备用于教学展示，模型分数未经概率校准。历史回测不能用于现场报警或生产决策。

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

1. 点击 **开始分析**，查看班次 **#1738**。XGBoost 得分约 0.2576，低于验证阈值 0.26，下一班实际发生了高能矿震。
2. 点击 **向岩知助手提问**，选择 **阈值降低 0.01**。再回到科研分析，把阈值调至 0.25 核对结果。切换页面会保留所选班次、模型和阈值。
3. 打开 **模型回测**，选择相同的阈值，筛选并导出待复核的记录。回测页独立运行。

| 测试集 · 516 个班次 | 命中 | 漏报 | 误报 |
| :--- | ---: | ---: | ---: |
| 阈值 0.26 | 24 | 10 | 228 |
| 阈值 0.25 | 25 | 9 | 238 |

**少漏报 1 次，增加 10 次误报。** 这是固定测试集上的敏感性分析。比较两种阈值的代价时，还需结合实际复核能力。模型选取和阈值设定见[实验记录](docs/experiments.md)。

![科研分析中的班次复核与 TreeSHAP 解释](docs/analysis.png)

| 三维矿山 | AI 智能体 |
| :--- | :--- |
| ![选择设备查看高亮](docs/mine.png) | ![智能体与班次上下文](docs/agent.png) |
| 启动服务后，在支持 WebGL 2 的浏览器中旋转模型并选择采煤机、液压支架或输送机。 | 查看当前班次的模型对比，使用自然语言查询历史记录、解释预测或检索本地文献。 |

## 数据与工具如何连接

```text
UCI 班次记录 ──→ 分组划分与训练 ──→ 留出集分数、TreeSHAP、五折对照
                                     │
                  ┌──────────────────┴────────────────┐
                  ↓                                   ↓
            浏览器本地计算                      Python 只读工具 ← 本地知识库
            图表与阈值复核                       ├─ HTTP → 网页智能体
            CSV 与报告导出                       └─ stdio → MCP 客户端
```

- [web/](web/)　首页、科研分析、Three.js 设备交互、智能体与独立回测页。
- [src/](src/)　训练与比较脚本、本机 API 和八个只读工具。
- [data/](data/)　公开原始数据、分数与复现实验所需的文件。
- [tests/](tests/)　运行 `python -m unittest -v` 检查数据隔离、预测解释、工具调用与文档权限。
- [skills/](skills/yanzhi-review/SKILL.md)　供支持 Skill 的客户端使用的班次复核流程。
- [docs/](docs/)　[方法手册](docs/guide.md)、[服务配置](docs/integration.md)、[实验记录](docs/experiments.md)和 [Three.js 许可](docs/THREE-LICENSE.txt)。

## 数据来源与许可

Sikora, M. & Wrobel, L. (2010). [seismic-bumps](https://doi.org/10.24432/C5W902). UCI Machine Learning Repository. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[原始 ZIP](https://archive.ics.uci.edu/static/public/266/seismic+bumps.zip) 中的 data/seismic-bumps.arff 原样保留，含字段、作者与论文说明。SHA-256 为 `aabe512fab65b36d1dfb462650b75cfd8d99d8cc2723e8ecb4e6f5e1caccd5a7`。正例直接取 class=1（下一班发生高能矿震，数据说明为能量高于 10⁴ J）。示例与结果是筛选、编码、评分和汇总后的衍生数据。

原始研究：Sikora M., Wrobel L. Application of rule induction algorithms for analysis of data collected by seismic hazard monitoring systems in coal mines. Archives of Mining Sciences, 55(1), 2010, 91–114.
