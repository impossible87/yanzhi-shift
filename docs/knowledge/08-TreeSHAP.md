# XGBoost 单样本预测的特征贡献

来源：[XGBoost Python API，Booster.predict 的 pred_contribs 参数说明](https://xgboost.readthedocs.io/en/stable/python/python_api.html#xgboost.Booster.predict)

## 负的 SHAP 值说明什么？

pred_contribs 返回逐项特征贡献及基线项。岩知的二分类 XGBoost 将贡献加到基线上得到原始对数几率，再通过 sigmoid 函数还原模型分数。负贡献使原始输出降低。

## 项目解读与限制

负贡献不等于概率下降同样的百分点，也不能推断物理因果。复核漏报时同时核对原始观测、分数与阈值距离及实际标签。这套解释只对应当前 XGBoost 模型。
