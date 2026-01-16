import os, io, re, unicodedata, yaml, math
from typing import List, Optional
from fastapi import FastAPI, UploadFile, File, Query, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import pandas as pd
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from sentence_transformers import SentenceTransformer, util

# ============================================
# 🔹 Configuración general
# ============================================
CORS_ORIGINS = os.getenv(
    "CORS_ORIGINS",
    "http://localhost:3000,http://localhost:5173,http://localhost:8080"
).split(",")

MAX_UPLOAD_MB = int(os.getenv("MAX_UPLOAD_MB", "15"))

app = FastAPI(title="ClasificadorIA UNSPSC", version="2.2.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in CORS_ORIGINS if o.strip()],
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"],
)

# ============================================
# 🔹 Utilidades
# ============================================
def norm(s: str) -> str:
    s = (s or "").lower()
    s = unicodedata.normalize("NFD", s)
    s = s.encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-z0-9\s]", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s

# ============================================
# 🔹 Funciones de reglas y confianza
# ============================================
def ensure_columns(df: pd.DataFrame):
    required = ["Proveedor/Centro", "suministrador", "Name 1"]
    missing = [c for c in required if c not in df.columns]
    if missing:
        raise HTTPException(status_code=400, detail=f"Faltan columnas obligatorias: {', '.join(missing)}")

def _pregunta_hit(text_norm: str, kw_list: list) -> bool:
    if not kw_list:
        return False
    for kw in kw_list:
        k = norm(str(kw))
        if k and k in text_norm:
            return True
    return False

def score_preguntas(text_norm: str):
    preguntas = RULES.get("preguntas") if isinstance(RULES, dict) else None
    if not preguntas or not isinstance(preguntas, list):
        return None, ""
    total = 0.0
    detalles = []
    for q in preguntas:
        try:
            peso = float(q.get("peso", 0.0))
        except Exception:
            peso = 0.0
        if peso <= 0:
            continue
        si_kws = q.get("si", []) or []
        pid = str(q.get("id", "Q"))
        hit = _pregunta_hit(text_norm, si_kws)
        if hit:
            total += peso
            detalles.append(f"{pid}=1(+{peso:.2f})")
        else:
            detalles.append(f"{pid}=0(+0)")
    score = max(0.0, min(1.0, total))
    return score, "; ".join(detalles)

def parse_confidence_value(raw) -> Optional[float]:
    try:
        if raw is None:
            return None
        s = str(raw).replace("%", "").strip()
        if "," in s and "." not in s:
            s = s.replace(",", ".")
        v = float(s)
        if v > 1.0:
            v = v / 100.0
        return max(0.0, min(1.0, v))
    except Exception:
        return None

def extract_confidence_from_row(r: pd.Series) -> Optional[float]:
    for col in ["Confianza", "confianza", "Confianza %", "Confidence", "score"]:
        if col in r and r.get(col) is not None:
            val = parse_confidence_value(r.get(col))
            if isinstance(val, float):
                return val
    return None

# ============================================
# 🔹 Cargar reglas y modelo TF-IDF existente
# ============================================
try:
    RULES = yaml.safe_load(open("rules.yaml", "r", encoding="utf-8"))
    CATS = RULES.get("categorias", {})
except Exception as e:
    CATS = {}
    print("WARN: No se pudo cargar rules.yaml:", e)

try:
    UNSPSC = pd.read_csv("unspsc_demo.csv").fillna("")
    UNSPSC["text"] = (UNSPSC["title_es"].map(str) + " " + UNSPSC["keywords"].map(str)).map(norm)
except Exception as e:
    raise RuntimeError(f"No fue posible cargar unspsc_demo.csv: {e}")

VEC = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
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

def score_unspsc_tfidf(text: str, top_k=1):
    Xq = VEC.transform([text])
    sims = cosine_similarity(Xq, UNSPSC_VEC)[0]
    idx = sims.argsort()[::-1][:top_k]
    return [{"code": str(UNSPSC.iloc[i]["code"]), "title": UNSPSC.iloc[i]["title_es"], "score": round(float(sims[i]), 3)} for i in idx]

def confianza(hits_reglas: int, sim: float) -> float:
    return max(0.0, min(1.0, 0.45 * hits_reglas + 0.55 * sim))

# ============================================
# 🔹 Cargar modelo semántico (BERT Colombia)
# ============================================
try:
    print("🔄 Cargando archivo UNSPSC XLS...")
    UNSPSC_XLS = pd.read_excel("clasificador_de_bienes_y_servicios_v14_1.xls", header=None)
    header_row = None
    for i, row in UNSPSC_XLS.iterrows():
        if any(str(cell).lower().startswith("código") for cell in row if pd.notna(cell)):
            header_row = i
            break

    df_unspsc = pd.read_excel("clasificador_de_bienes_y_servicios_v14_1.xls", header=header_row)
    df_unspsc = df_unspsc.rename(columns=lambda x: str(x).strip())
    print("🧩 Columnas detectadas en UNSPSC XLS:", df_unspsc.columns.tolist())
    print("📘 Primeras filas del archivo:")
    print(df_unspsc.head(5))

    # --- Detección robusta de columnas ---
    def normalizar_columna(c):
        c_norm = unicodedata.normalize("NFD", c).encode("ascii", "ignore").decode().lower().strip()
        c_norm = re.sub(r"[^a-z0-9\s]", " ", c_norm)
        return c_norm

    columnas_norm = {normalizar_columna(c): c for c in df_unspsc.columns}
    col_codigo = next((v for k, v in columnas_norm.items() if "codigo producto" in k or k.endswith("codigo")), None)
    col_descripcion = next((v for k, v in columnas_norm.items() if "nombre producto" in k or "descripcion" in k), None)

    if not col_codigo or not col_descripcion:
        raise RuntimeError(f"No se pudieron identificar las columnas de código y descripción. Columnas disponibles: {df_unspsc.columns.tolist()}")

    print(f"📄 Usando columnas → Código: {col_codigo} | Descripción: {col_descripcion}")

    df_unspsc = df_unspsc.dropna(subset=[col_descripcion])
    df_unspsc[col_descripcion] = df_unspsc[col_descripcion].astype(str).str.lower()

    print("🔄 Cargando modelo BERT (distiluse-base-multilingual-cased-v2)...")
    model_unspsc = SentenceTransformer("./models/distiluse-base-multilingual-cased-v2")
    embeddings_unspsc = model_unspsc.encode(df_unspsc[col_descripcion].tolist(), convert_to_tensor=True, show_progress_bar=False)
    print("✅ Modelo BERT cargado correctamente.")
except Exception as e:
    model_unspsc = None
    embeddings_unspsc = None
    print("⚠️ No se pudo cargar el modelo BERT:", e)

def score_unspsc_bert(text: str, top_k=5):
    if model_unspsc is None or embeddings_unspsc is None or not text.strip():
        return []
    q_vec = model_unspsc.encode(text, convert_to_tensor=True)
    sims = util.pytorch_cos_sim(q_vec, embeddings_unspsc)[0]
    mejores_idx = sims.topk(top_k).indices.tolist()
    resultados = []
    for idx in mejores_idx:
        fila = df_unspsc.iloc[idx]
        resultados.append({
            "code": str(fila[col_codigo]),
            "title": fila[col_descripcion],
            "score": round(float(sims[idx]), 3)
        })
    return resultados

# ============================================
# 🔹 Modelo de salida
# ============================================
class ItemOut(BaseModel):
    estado: str = "Suggested"
    proveedor: str
    descripcion: str
    categoria: str
    unspsc: str
    confianza: Optional[float] = Field(default=None)
    comentario: str = ""
    proveedor_centro: str = ""
    suministrador: str = ""
    name1: str = ""
    name2: str = ""
    name3: str = ""
    name4: str = ""
    name5: str = ""
    name6: str = ""

# ============================================
# 🔹 Endpoints
# ============================================
@app.get("/health")
def health():
    modelo = "BERT + TFIDF" if model_unspsc else "Solo TFIDF"
    return {"ok": True, "modelo": modelo}

@app.get("/unspsc/search")
def unspsc_search(q: str = Query(""), limit: int = 10, modo: str = "auto"):
    qn = norm(q)
    if not qn:
        return []

    if modo in ("bert", "auto") and model_unspsc is not None:
        resultados = score_unspsc_bert(qn, top_k=limit)
        fuente = "bert"
    else:
        resultados = score_unspsc_tfidf(qn, top_k=limit)
        fuente = "tfidf"

    return {"query": q, "modelo": fuente, "results": resultados}

@app.post("/classify")
async def classify(file: UploadFile = File(...), top_k: int = 1):
    if hasattr(file, "size") and file.size and file.size > MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=413, detail=f"Archivo supera {MAX_UPLOAD_MB}MB")

    content = await file.read()
    try:
        df = pd.read_csv(io.BytesIO(content)) if file.filename.lower().endswith(".csv") else pd.read_excel(io.BytesIO(content))
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"No se pudo leer el archivo: {e}")

    ensure_columns(df)

    items: List[dict] = []
    row_id = 1
    for _, r in df.iterrows():
        conf_val = extract_confidence_from_row(r)
        prov_centro = str(r.get("Proveedor/Centro") or "")
        sumin = str(r.get("suministrador") or "")
        n1 = str(r.get("Name 1") or "")
        texto = " ".join([n1, str(r.get("Name 2") or ""), str(r.get("Name 3") or "")])
        tnorm = norm(texto)

        cat, hits = score_categoria(tnorm)

        if model_unspsc is not None:
            top = score_unspsc_bert(tnorm, top_k=max(1, top_k))
        else:
            top = score_unspsc_tfidf(tnorm, top_k=max(1, top_k))

        best = top[0] if top else {"code": "00000000", "title": "Sin sugerencia", "score": 0.0}
        conf_auto = confianza(hits, best["score"])
        conf_q, q_detail = score_preguntas(tnorm)

        if isinstance(conf_val, float):
            final_conf = conf_val
            fuente = "archivo"
        elif isinstance(conf_q, float) and conf_q > 0:
            final_conf = conf_q
            fuente = "preguntas"
        else:
            final_conf = conf_auto
            fuente = "auto"

        out = ItemOut(
            proveedor=(sumin or prov_centro),
            descripcion=n1,
            categoria=cat,
            unspsc=best["code"],
            confianza=final_conf,
            comentario=(f"Top1: {best['title']} (sim={best['score']:.2f}) · fuente={fuente}"),
            proveedor_centro=prov_centro,
            suministrador=sumin,
            name1=n1
        ).model_dump()
        out["id"] = str(row_id)
        items.append(out)
        row_id += 1

    conf_vals = [i["confianza"] for i in items if isinstance(i.get("confianza"), (int, float))]
    stats = {"total": len(items), "avg_conf": round(sum(conf_vals)/len(conf_vals), 4) if conf_vals else 0.0}
    return {"items": items, "stats": stats}

# ============================================
# 🔹 Persistencia ligera de reportes (JSON)
# ============================================
import json, datetime

REPORTS_FILE = "reports.json"

@app.post("/api/report")
def save_report(report: dict):
    """Guarda un reporte de clasificación en formato JSONL (una línea por carga)."""
    try:
        report["timestamp"] = datetime.datetime.now().isoformat()
        with open(REPORTS_FILE, "a", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False)
            f.write("\n")
        return {"status": "ok", "message": "Reporte guardado correctamente"}
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"No se pudo guardar el reporte: {e}")

@app.get("/api/reports")
def get_reports():
    """Devuelve el historial completo de reportes guardados."""
    try:
        if not os.path.exists(REPORTS_FILE):
            return []
        with open(REPORTS_FILE, "r", encoding="utf-8") as f:
            lines = [json.loads(line) for line in f if line.strip()]
        return sorted(lines, key=lambda x: x.get("timestamp", ""), reverse=True)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"No se pudo leer el archivo de reportes: {e}")
