import React, { useState } from "react";
import { classifyFile, type Item } from "../services/classifier";

export default function UploadProcesar() {
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<Item[]>([]);
  const [stats, setStats] = useState<{ total: number; avg_conf: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // ----------- Procesar archivo con el backend -----------
  async function onProcess() {
    if (!file) return;
    setLoading(true);
    setError(null);
    try {
      const { items, stats } = await classifyFile(file);
      setItems(items);
      setStats(stats);
    } catch (e: any) {
      setError(e?.message || "Error procesando archivo");
    } finally {
      setLoading(false);
    }
  }

  // ----------- Exportar resultados como CSV seguro -----------
  function csvEscape(v: unknown) {
    const s = (v ?? "").toString();
    const needsQuotes = /[",\n\r]/.test(s);
    const doubled = s.replace(/"/g, '""'); // CSV: duplicar comillas internas
    return needsQuotes ? `"${doubled}"` : doubled;
  }

  function exportCSV() {
    const header = [
      "Estado",
      "Proveedor",
      "Descripción",
      "Categoría",
      "UNSPSC",
      "Confianza",
      "Comentario",
    ].join(",");

    const rows = items.map((it) =>
      [
        csvEscape(it.estado),
        csvEscape(it.proveedor),
        csvEscape(it.descripcion),
        csvEscape(it.categoria),
        csvEscape(it.unspsc),
        csvEscape(Math.round((it.confianza ?? 0) * 100) + "%"),
        csvEscape(it.comentario),
      ].join(",")
    );

    // Agrega BOM para Excel y genera el archivo
    const bom = "\uFEFF";
    const blob = new Blob([bom + header + "\n" + rows.join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `clasificacion_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // ----------- Renderizado del componente -----------
  return (
    <div style={{ maxWidth: 960, margin: "2rem auto", fontFamily: "sans-serif" }}>
      <h2>Clasificador IA — Cargar y Procesar</h2>
      <p>
        Sube un archivo <strong>CSV</strong> o <strong>XLSX</strong> con columnas:
        <code> Proveedor/Centro </code>, <code>suministrador</code>, <code>Name 1</code>.
      </p>

      <input
        type="file"
        accept=".csv,.xlsx"
        onChange={(e) => setFile(e.target.files?.[0] || null)}
      />
      <div style={{ marginTop: 8 }}>
        <button onClick={onProcess} disabled={!file || loading}>
          {loading ? "Procesando..." : "Procesar"}
        </button>
      </div>

      {error && <p style={{ color: "crimson" }}>{error}</p>}

      {stats && (
        <div style={{ marginTop: 16 }}>
          <strong>Total:</strong> {stats.total} ·{" "}
          <strong>Confianza promedio:</strong>{" "}
          {Math.round(stats.avg_conf * 100)}%
          <div style={{ marginTop: 8 }}>
            <button onClick={exportCSV} disabled={!items.length}>
              Exportar CSV
            </button>
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div style={{ marginTop: 16, overflowX: "auto" }}>
          <table border={1} cellPadding={6} style={{ minWidth: 800 }}>
            <thead>
              <tr>
                <th>Estado</th>
                <th>Proveedor</th>
                <th>Descripción</th>
                <th>Categoría</th>
                <th>UNSPSC</th>
                <th>Confianza</th>
                <th>Comentario</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => (
                <tr key={i}>
                  <td>{it.estado}</td>
                  <td>{it.proveedor}</td>
                  <td>{it.descripcion}</td>
                  <td>{it.categoria}</td>
                  <td>{it.unspsc}</td>
                  <td>{Math.round(it.confianza * 100)}%</td>
                  <td>{it.comentario}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
