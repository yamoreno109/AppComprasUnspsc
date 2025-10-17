# ClasificadorIA API (MVP sin base de datos)

Backend FastAPI **sin BD** para clasificar ítems por **categoría interna** y **UNSPSC** usando reglas + similitud TF‑IDF.

## Ejecutar en local

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app:app --reload --port 8000
```

**Endpoints**
- `GET /health` — estado del servicio
- `POST /classify` — subir `.xlsx`/`.csv`; devuelve `{ items, stats }`
- `GET /unspsc/search?q=` — autocompletar UNSPSC por texto

## Variables
- CORS_ORIGINS (coma separada) — orígenes permitidos
- MAX_UPLOAD_MB — límite de carga (por defecto 15MB)

## Notas
- No hay persistencia: todo se procesa en memoria.
- Reemplaza `unspsc_demo.csv` por tu catálogo oficial cuando quieras.
- Edita `rules.yaml` para ajustar tu taxonomía de categorías internas.
