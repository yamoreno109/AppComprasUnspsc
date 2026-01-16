// src/services/classifier.ts
const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

/** 🔹 Clasificar archivo Excel/CSV */
export async function classifyFile(file: File) {
  const formData = new FormData();
  formData.append("file", file);

  const res = await fetch(`${API_BASE}/classify`, {
    method: "POST",
    body: formData,
  });

  if (!res.ok) throw new Error(`Error al clasificar productos (${res.status})`);
  return await res.json(); // { items, stats }
}

export async function searchUnspsc(q: string, modo = "bert", limit = 1) {
  const url = `${API_BASE}/unspsc/search?q=${encodeURIComponent(q)}&modo=${modo}&limit=${limit}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Error ${res.status}: ${await res.text()}`);
  return res.json();
}
