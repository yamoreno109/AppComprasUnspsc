import { Question, ConfidenceRequest, ConfidenceResponse } from "@/types/confidence";

const BASE = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

export async function fetchQuestions(): Promise<Question[]> {
  const res = await fetch(`${BASE}/confidence/questions`);
  if (!res.ok) throw new Error("No se pudo obtener el cuestionario");
  return res.json();
}

export async function postConfidence(body: ConfidenceRequest): Promise<ConfidenceResponse> {
  const res = await fetch(`${BASE}/confidence/score`, {
    method: "POST",
    headers: { "Content-Type": "application/json"},
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("No se pudo calcular la confianza");
  return res.json();
}
