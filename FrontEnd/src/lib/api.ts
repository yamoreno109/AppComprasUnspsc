export async function classifyFile(file: File) {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch("http://localhost:8000/classify", {
    method: "POST",
    body: formData,
  });

  if (!res.ok) throw new Error("Error al clasificar productos");
  return await res.json();
}

export async function searchUnspsc(
  query: string,
  modo: "bert" | "tfidf" | "auto" = "auto",
  limit = 5
) {
  const url = new URL("http://localhost:8000/unspsc/search");
  url.searchParams.append("q", query);
  url.searchParams.append("modo", modo);
  url.searchParams.append("limit", limit.toString());

  const res = await fetch(url.toString());
  if (!res.ok) throw new Error("Error en búsqueda UNSPSC");
  return await res.json();
}

// ============================================
// 🆕 Reportes históricos
// ============================================

/**
 * Guarda un nuevo reporte de clasificación en el backend
 * @param report { total, sugeridos, aprobados, manuales, promedio }
 */
export async function saveReport(report: any) {
  const res = await fetch("http://localhost:8000/api/report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(report),
  });
  if (!res.ok) throw new Error("Error al guardar reporte");
  return await res.json();
}

/**
 * Obtiene todos los reportes guardados desde el backend
 */
export async function getReports() {
  const res = await fetch("http://localhost:8000/api/reports");
  if (!res.ok) throw new Error("Error al cargar reportes");
  return await res.json();
}
