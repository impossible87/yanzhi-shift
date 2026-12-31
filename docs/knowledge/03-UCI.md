# Seismic-Bumps 的预测对象与监测字段

来源：[Sikora 与 Wrobel，UCI Machine Learning Repository，2010，数据集 266，DOI 10.24432/C5W902，CC BY 4.0，字段 1–19](https://archive.ics.uci.edu/dataset/266/seismic%2Bbumps)

## 预测的是哪一班？阈值 10⁴ J 是什么意思？

数据来自波兰一座煤矿的两个长壁工作面。class=1 指下一班出现能量高于 10⁴ J 的矿震。它是构造标签的物理判据。模型筛查阈值 0.26 则是无量纲的决策分界。

## 项目解读与限制

shift 的 W、N 分别表示采煤班和准备班。gpuls 对应最活跃检波器的脉冲数，genergy 是该检波器测得的能量，nbumps 是上一班矿震数量。班次编号取自文件行号，不能直接计算提前预警时长。
