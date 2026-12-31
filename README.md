# 岩知 · 矿山多源监测异常识别与高能矿震风险回测

上一班的矿震和地震声学监测记录，能否帮助筛查下一班的高能矿震？这个项目用波兰一座煤矿两个长壁工作面的公开数据，比较三种分类模型，并用孤立森林单独标记少见的监测组合。无需联网即可逐条核对测试样本。

**研究与教学原型。** 只做历史班次回测，没有接入矿井设备。分数未做概率校准，不提供报警、停产或人员调度依据。矿震标签不能替代伤亡事故、瓦斯突出或冲击地压事故标签。

## 一分钟演示

下载仓库 ZIP 并解压，双击 `index.html`，保持两个数据脚本和页面在同一目录。无需安装 Python。如需重新训练，见下文。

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

最后一条命令重新训练同一组模型，读取 18 列无标签 CSV，生成 local/screened.csv。example.csv 来自测试集前五行，仅用于演示格式。请保持原字段、单位和统计窗口。score0/1/2 与 flag0/1/2 依次对应逻辑回归、随机森林和 XGBoost，flag 使用固定验证阈值。unusual 是独立的异常标记。网页只读预计算结果，不上传文件。导出表的 result 列对应界面当前阈值，flag 列仍对应原始验证阈值。

## 数据来源与许可

Sikora, M. & Wrobel, L. (2010). [seismic-bumps](https://doi.org/10.24432/C5W902). UCI Machine Learning Repository. [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

[原始 ZIP](https://archive.ics.uci.edu/static/public/266/seismic+bumps.zip) 中的 seismic-bumps.arff 原样保留，含字段、作者与论文说明。SHA-256 为 `aabe512fab65b36d1dfb462650b75cfd8d99d8cc2723e8ecb4e6f5e1caccd5a7`。正例直接取 class=1（下一班发生高能矿震，数据说明为能量高于 10⁴ J）。示例与结果是筛选、编码、评分和汇总后的衍生数据。

原始研究：Sikora M., Wrobel L. Application of rule induction algorithms for analysis of data collected by seismic hazard monitoring systems in coal mines. Archives of Mining Sciences, 55(1), 2010, 91–114.
