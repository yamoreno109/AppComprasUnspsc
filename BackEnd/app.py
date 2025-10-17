import os, io, re, unicodedata, yaml
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

# ----------- Config -----------
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173,http://localhost:8080").split(",")
MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "15"))

app = FastAPI(title="ClasificadorIA (MVP sin BD)", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in CORS_ORIGINS if o.strip()],
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)

# ----------- Utilidades -----------
def norm(s: str) -> str:
    s = (s or "").lower()
    s = unicodedata.normalize("NFD", s)
    s = s.encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s

def ensure_columns(df: pd.DataFrame):
    required = ["Proveedor/Centro", "suministrador", "Name 1"]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f"Faltan columnas obligatorias: {', '.join(missing)}")

# ----------- Carga reglas & UNSPSC (archivos locales) -----------
try:
    RULES = yaml.safe_load(open("rules.yaml", "r", encoding="utf-8"))
    CATS = RULES.get("categorias", {})
except Exception as e:
    CATS = {}
    print("WARN: No se pudo cargar rules.yaml:", e)

try:
    UNSPSC = pd.read_csv("C:/Users/ymoreno/OneDrive - CUEROS VELEZ S A S/Escritorio/Nose/AppClasificacion/BackEnd/unspsc_demo.csv").fillna("")
    UNSPSC["text"] = (UNSPSC["title_es"].map(str) + " " + UNSPSC["keywords"].map(str)).map(norm)
except Exception as e:
    raise RuntimeError("No fue posible cargar unspsc_demo.csv: %s" % e)

# Precalcular TF-IDF
VEC = TfidfVectorizer(ngram_range=(1,2), min_df=1)
VEC.fit(UNSPSC["text"])
UNSPSC_VEC = VEC.transform(UNSPSC["text"])

def score_categoria(text: str):
    best_name, best_hits = "General", 0
    for _, cat in CATS.items():
        hits = sum(1 for kw in cat.get("keywords", []) if kw in text)
        if hits > best_hits:
            best_hits = hits
            best_name = cat.get("nombre", "General")
    return best_name, best_hits

def score_unspsc(text: str, top_k=1):
    Xq = VEC.transform([text])
    sims = cosine_similarity(Xq, UNSPSC_VEC)[0]
    idx = sims.argsort()[::-1][:top_k]
    return [{"code": str(UNSPSC.iloc[i]["code"]), "title": UNSPSC.iloc[i]["title_es"], "score": float(sims[i])} for i in idx]

def confianza(hits_reglas: int, sim: float) -> float:
    # mezcla simple y estable
    return max(0.0, min(1.0, 0.45*hits_reglas + 0.55*sim))

# ----------- Modelos -----------
class ItemOut(BaseModel):
    # resultado del modelo
    estado: str = "Suggested"
    proveedor: str                     # alias mostrado en tabla
    descripcion: str                   # Name 1 principal
    categoria: str
    unspsc: str
    confianza: float
    comentario: str = ""

    # columnas crudas del Excel (nuevas)
    proveedor_centro: str = ""         # "Proveedor/Centro"
    suministrador: str = ""            # "suministrador"
    name1: str = ""
    name2: str = ""
    name3: str = ""
    name4: str = ""
    name5: str = ""
    name6: str = ""

# ----------- Endpoints -----------
@app.get("/health")
def health():
    return {"ok": True}

@app.get("/unspsc/search")
def unspsc_search(q: str = Query(""), limit: int = 10):
    qn = norm(q)
    if not qn:
        return []
    Xq = VEC.transform([qn])
    sims = cosine_similarity(Xq, UNSPSC_VEC)[0]
    idx = sims.argsort()[::-1][:max(1, min(limit, 50))]
    return [{"code": str(UNSPSC.iloc[i]["code"]), "title": UNSPSC.iloc[i]["title_es"], "score": float(sims[i])} for i in idx]

@app.post("/classify")
async def classify(file: UploadFile = File(...), top_k: int = 1):
    # Límite de tamaño
    if hasattr(file, "size") and file.size and file.size > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Archivo supera {MAX_UPLOAD_MB}MB")
    content = await file.read()

    # Detecta CSV o Excel
    try:
        if file.filename.lower().endswith(".csv"):
            df = pd.read_csv(io.BytesIO(content))
        else:
            df = pd.read_excel(io.BytesIO(content))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"No se pudo leer el archivo: {e}")

    ensure_columns(df)

    items: List[dict] = []
    for _, r in df.iterrows():
        prov_centro = str(r.get("Proveedor/Centro") or "")
        sumin = str(r.get("suministrador") or "")

        n1 = str(r.get("Name 1") or "")
        n2 = str(r.get("Name 2") or "")
        n3 = str(r.get("Name 3") or "")
        n4 = str(r.get("Name 4") or "")
        n5 = str(r.get("Name 5") or "")
        n6 = str(r.get("Name 6") or "")

        # texto para el matching
        texto = " ".join([n1, n2, n3, n4, n5, n6])
        tnorm = norm(texto)
        cat, hits = score_categoria(tnorm)
        top = score_unspsc(tnorm, top_k=max(1, top_k))
        best = top[0] if top else {"code": "00000000", "title": "Sin sugerencia", "score": 0.0}
        conf = confianza(hits, best["score"])

        items.append(ItemOut(
            proveedor=(sumin or prov_centro),
            descripcion=n1,
            categoria=cat,
            unspsc=best["code"],
            confianza=round(conf, 4),
            comentario=f"Top1: {best['title']} (sim={best['score']:.2f})",

            proveedor_centro=prov_centro,
            suministrador=sumin,
            name1=n1, name2=n2, name3=n3, name4=n4, name5=n5, name6=n6,
        ).model_dump())

    stats = {
        "total": len(items),
        "avg_conf": round(sum(i["confianza"] for i in items)/len(items), 4) if items else 0.0
    }
    return {"items": items, "stats": stats}
