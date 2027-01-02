"""Read-only tools over frozen experiment artifacts. Optional local Ollama embeddings."""
import json
import retrieval
import re
from threading import Lock
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import ConfigDict, TypeAdapter, validate_call
from sklearn.feature_extraction.text import TfidfVectorizer

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "data/results.js").read_text(encoding="utf8").split("=", 1)[1].strip().rstrip(";"))
SHAP = json.loads((ROOT / "data/shap.js").read_text(encoding="utf8").split("=", 1)[1].strip().rstrip(";"))
INDEX = {r["id"]: r for r in DATA["rows"]}
TOOLS = {}
SCHEMAS = []
Model = Literal[0, 1, 2]


def tool(fn):
    schema = TypeAdapter(fn).json_schema()
    schema["additionalProperties"] = False
    SCHEMAS.append({"type": "function", "function": {
        "name": fn.__name__, "description": fn.__doc__, "parameters": schema}})
    TOOLS[fn.__name__] = validate_call(config=ConfigDict(extra="forbid"))(fn)
    return fn


def limit(model, threshold):
    t = DATA["models"][model]["threshold"] if threshold is None else threshold
    if not 0 <= t <= 1:
        raise ValueError("Threshold must be in [0,1]")
    return t


@tool
def query_monitoring_data(sample_id: int) -> dict:
    """按 UCI 样本编号返回测试集原始18项特征与下一班真实标签。"""
    row = INDEX[sample_id]
    return {k: v for k, v in row.items() if not k.startswith(("flag", "score"))
            and k not in ("anomaly", "unusual")}


@tool
def detect_anomalies() -> dict:
    """孤立森林标记的罕见样本和真实正例数。不能推断设备故障。"""
    outliers = [r for r in INDEX.values() if r["unusual"]]
    return {"cutoff": DATA["cutoff"], "count": len(outliers),
            "ids": [r["id"] for r in outliers], "actual_positive": sum(r["actual"] for r in outliers)}


@tool
def predict_seismic_risk(sample_id: int, model: Model = 2, threshold: float | None = None) -> dict:
    """查历史预测，模型0逻辑回归、1随机森林、2 XGBoost。分数不是概率。"""
    row = INDEX[sample_id]
    t = limit(model, threshold)
    score = row[f"score{model}"]
    return dict(id=sample_id, model=DATA["models"][model]["name"], score=score, threshold=t,
                flagged=score >= t, actual=row["actual"], unusual=bool(row["unusual"]))


@tool
def evaluate_threshold(model: Model = 2, threshold: float | None = None) -> dict:
    """统计指定阈值的 TP、FP、TN、FN、召回率、精确率、误报率和漏报编号。"""
    t = limit(model, threshold)
    flagged = [r for r in INDEX.values() if r[f"score{model}"] >= t]
    misses = [r["id"] for r in INDEX.values() if r[f"score{model}"] < t and r["actual"]]
    tp = sum(r["actual"] for r in flagged)
    fp = len(flagged) - tp
    fn = len(misses)
    tn = len(INDEX) - tp - fp - fn
    return dict(model=DATA["models"][model]["name"], threshold=t, tp=tp, fp=fp, fn=fn, tn=tn,
                recall=tp/(tp+fn), precision=tp/len(flagged) if flagged else None,
                false_positive_rate=fp/(fp+tn), missed_ids=misses)


@tool
def compare_models() -> list:
    """比较三种模型的固定验证阈值、留出测试表现与五折多源对照 AP。"""
    means = json.loads((ROOT/"data/comparison.js").read_text(encoding="utf8").split("=", 1)[1].strip().rstrip(";"))
    return [dict(name=m["name"], threshold=m["threshold"], test=m["test"],
                 five_fold_ap=means[m["name"]]) for m in DATA["models"]]


@tool
def explain_prediction(sample_id: int) -> dict:
    """仅解释 XGBoost，用 TreeSHAP 的原始对数几率贡献。不是因果或概率增量。"""
    row = SHAP[str(sample_id)]
    terms = sorted(((k,v) for k,v in row.items() if k != "base"), key=lambda x:-abs(x[1]))
    return dict(id=sample_id, model="XGBoost", base=row["base"], margin=sum(row.values()),
                score=INDEX[sample_id]["score2"], log_odds_contributions=dict(terms))


def chunks(name, text, page=None):
    text = re.sub(r"\s+", " ", text).strip()
    for start in range(0, len(text), 350):
        if start and len(text)-start<=70:
            break
        yield {"source":name, "page":page, "offset":start, "text":text[start:start+420]}


_lock = Lock()


def library():
    with _lock:
        return _build_index()


@lru_cache(maxsize=1)
def _build_index():
    docs = list(retrieval.notes())
    for name in ("docs/guide.md", "docs/experiments.md", "docs/external-data.md", "docs/screening.md", "README.md"):
        docs.extend(chunks(name, (ROOT/name).read_text(encoding="utf-8-sig")))
    for path in sorted((ROOT/"knowledge").glob("*")):
        if not path.is_file() or path.is_symlink() or path.stat().st_size > 20_000_000:
            continue
        try:
            docs.extend(read_source(path))
        except Exception:
            import sys
            print("Skipped unreadable document:", path.name, file=sys.stderr)
    vectorizer = TfidfVectorizer(analyzer="char", ngram_range=(2, 4), max_features=75000)
    matrix = vectorizer.fit_transform(list(map(retrieval.describe, docs)))
    return docs, vectorizer, matrix


def read_source(path):
    if path.suffix.lower() in {".md", ".txt"}:
        yield from chunks(path.name, path.read_text(encoding="utf-8-sig")[:500000])
    if path.suffix.lower() == ".pdf":
        from pypdf import PdfReader
        for i, page in enumerate(PdfReader(path).pages[:300], 1):
            text = page.extract_text() or ""
            if i == 1 and "您可能感兴趣的其他文章" in text:
                continue
            # Exclude the bibliography without dropping conclusions on the same page.
            marker = re.search(r"(?im)^\s*(?:参考文献(?:\(References\))?[：:]?|References)\s*$", text)
            yield from chunks(path.name, text[:marker.start()] if marker else text, i)
            if marker:
                break


@tool
def search_safety_knowledge(query: str) -> list:
    """检索本地资料，返回最多3段原文、文件、页码或字符位置。无证据不要推断。"""
    return retrieval.retrieve(query, library())


@tool
def generate_report(sample_id: int, model: Model = 2, threshold: float | None = None) -> dict:
    """汇总本次回测、样本与异常检测的结构化报告，不写入磁盘。"""
    return {"sample":predict_seismic_risk(sample_id, model, threshold),
            "test":evaluate_threshold(model, threshold), "anomalies":detect_anomalies(),
            "source":"UCI 266 · https://doi.org/10.24432/C5W902",
            "scope":"历史分组回测，不用于现场决策。"}


if __name__ == "__main__":
    from mcp.server.fastmcp import FastMCP
    mcp = FastMCP("Yanzhi")
    for func in TOOLS.values():
        mcp.tool()(func.__wrapped__)
    mcp.run(transport="stdio")
