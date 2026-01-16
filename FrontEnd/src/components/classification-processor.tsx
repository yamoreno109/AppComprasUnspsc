import { useState } from "react";
import { classifyFile, searchUnspsc } from "@/services/classifier";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";

export function ClassificationProcessor() {
  const [data, setData] = useState<any[]>([]);
  const [stats, setStats] = useState<any>();
  const [loading, setLoading] = useState(false);

  // 🔹 Normaliza los campos del backend a los del frontend
  const normalizeItems = (items: any[]) =>
    items.map((i) => ({
      id: i.id,
      proveedor: i.proveedor,
      name1: i.descripcion,
      categoriaSugerida: i.categoria,
      unspsc: i.unspsc,
      confianza: i.confianza,
      comentario: i.comentario,
      status: i.estado?.toLowerCase() ?? "suggested",
    }));

  // 🔹 Subir archivo y clasificar
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const result = await classifyFile(file);
      setData(normalizeItems(result.items));
      setStats(result.stats);
    } catch (err: any) {
      alert("Error al clasificar: " + err.message);
    } finally {
      setLoading(false);
    }
  };

  // 🔹 Recalcular UNSPSC para una fila específica
  const handleAutoUnspsc = async (item: any) => {
    const dataRes = await searchUnspsc(item.name1, "bert", 1);
    if (dataRes.results.length > 0) {
      const top = dataRes.results[0];
      setData((prev) =>
        prev.map((i) =>
          i.id === item.id
            ? {
                ...i,
                unspsc: top.code,
                categoriaSugerida: top.title,
                comentario: `Top1: ${top.title} (sim=${top.score.toFixed(2)}) · fuente=auto`,
                confianza: top.score,
              }
            : i
        )
      );
    }
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex justify-between items-center">
        <h1 className="text-2xl font-bold">Clasificador de Productos</h1>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={handleUpload} />
      </div>

      {loading ? (
        <p className="text-muted-foreground">Procesando archivo...</p>
      ) : (
        <DataTable
          data={data}
          stats={stats}
          onUpdateItem={(id, updates) => {
            setData((prev) =>
              prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
            );
          }}
        />
      )}
    </div>
  );
}
