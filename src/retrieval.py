"""Hybrid retrieval. Only the loopback Ollama service handles embeddings."""
from pathlib import Path
from hashlib import sha256
import json
import re
import threading
from functools import lru_cache
import httpx
import numpy as np

ROOT = Path(__file__).resolve().parents[1]
MODEL = 'qwen3-embedding:0.6b'
LOCK = threading.Lock()
BASE = 'http://127.0.0.1:11434/api'


def notes():
    for file in sorted((ROOT/'docs/knowledge').glob('*.md')):
        text = file.read_text(encoding='utf8')
        match = re.search(r'来源：\[(.+?)\]\((https://[^\s]+)\)',text)
        if not match:
            continue
        yield dict(source=file.name, title=text.splitlines()[0][2:], page=None,
                   offset=0, reference=match[1], url=match[2],
                   text=text.split('## ',1)[1].replace('## ','').strip())


def norm(a):
    x = np.asarray(a, dtype=np.float32)
    if x.ndim != 2 or not np.isfinite(x).all():
        raise ValueError('bad embeddings')
    lengths = np.linalg.norm(x, axis=1, keepdims=True)
    if np.any(lengths < 1e-7):
        raise ValueError('zero embedding')
    return x/lengths


def embed(client, texts):
    r = client.post(BASE+'/embed', json={'model':MODEL, 'input':texts, 'truncate':False})
    r.raise_for_status()
    vectors = norm(r.json()['embeddings'])
    if len(vectors) != len(texts):
        raise ValueError('batch size')
    return vectors


def describe(doc):
    if 'title' not in doc:
        return doc['text']
    return doc['title']+' '+doc['reference']+'\n'+doc['text']


@lru_cache(maxsize=1)
def cached_vectors(key, texts):
    folder = ROOT/'local'
    file = folder/'qwen-index.npz'
    with LOCK:
        if file.exists():
            try:
                with np.load(file, allow_pickle=False) as cache:
                    if str(cache['key']) == key and len(cache['vectors']) == len(texts):
                        return norm(cache['vectors'])
            except (ValueError,KeyError,OSError,EOFError):
                pass
        with httpx.Client(timeout=90,trust_env=False) as client:
            matrix = np.vstack([embed(client,list(texts[i:i+16])) for i in range(0,len(texts),16)])
        folder.mkdir(exist_ok=True)
        import tempfile
        with tempfile.NamedTemporaryFile(dir=folder,delete=False) as f:
            np.savez(f,key=key,vectors=matrix)
        Path(f.name).replace(file)
        return matrix


def index(docs):
    texts=tuple(map(describe, docs))
    with httpx.Client(timeout=2,trust_env=False) as client:
        models=client.get(BASE+'/tags').json()['models']
    digest=next((m['digest'] for m in models if m['name']==MODEL),None)
    if not digest:
        raise ValueError('not installed')
    key=sha256(json.dumps([digest,texts],ensure_ascii=False).encode()).hexdigest()
    return cached_vectors(key,texts)


def info(docs):
    status=dict(model=MODEL, documents=len({d['source'] for d in docs}),
                chunks=len(docs), notes=sum(bool(d.get('reference')) for d in docs))
    try:
        status['dimensions']=int(index(docs).shape[1])
    except (httpx.HTTPError,ValueError,KeyError,OSError):
        status['dimensions']=0
    return status


def retrieve(query, library):
    docs,tfidf,matrix=library
    query=query.strip()[:500]
    if not query:
        return []
    words=(matrix @ tfidf.transform([query]).T).toarray().ravel()
    try:
        vectors=index(docs)
        with httpx.Client(timeout=45,trust_env=False) as client:
            q=embed(client,['Instruct: Given a mining safety question, retrieve relevant evidence.\nQuery: '+query])[0]
        dense=vectors @ q
        # Penalize incidental matches, reward exact technical vocabulary.
        scores=.7*dense+.3*np.minimum(1,words*2)
        scores+=np.array([.04 if "title" in d else 0. for d in docs])
        valid=((words>.065)&(dense>.35))|(dense>.57)
        # Keep a literal technical term in a curated title even when its
        # short query has little semantic context for the embedding model.
        if len(query) >= 4:
            exact = np.array(
                [query.casefold() in d.get("title", "").casefold() for d in docs]
            )
            valid |= exact
            scores[exact] = np.maximum(scores[exact], 0.7)
        # README examples repeat the exact queries. Prefer primary material
        # when a relevant source also matches, without suppressing setup help.
        manual=np.array([d['source']=='README.md' for d in docs])
        if np.any(valid & ~manual & (scores>=.34)):
            scores[manual]*=.55
        valid &= scores >= max(.34, float(scores.max())*.66)
        method='Qwen3 + TF-IDF'
    except (httpx.HTTPError,ValueError,KeyError,OSError):
        # Short technical terms can be drowned out by long paper titles or README examples.
        scores=words.copy()
        tokens={query[i:i+2] for i in range(len(query)-1)}
        for i,d in enumerate(docs):
            if d['source']=='README.md':
                scores[i]*=.4
            title=d.get('title','')
            overlap=sum(token in title for token in tokens)
            if overlap>=2 or (len(query)>=2 and query in title):
                scores[i]+=min(.18,.04*overlap)
        valid=scores>.065
        method='TF-IDF'
    used=set()
    hits=[]
    for i in np.argsort(-scores):
        d=docs[i]
        if not valid[i] or d['source'] in used:
            continue
        used.add(d['source'])
        hits.append(dict(d,method=method))
        if len(hits)==3:
            break
    return hits
