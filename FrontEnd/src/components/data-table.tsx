import { useState, useMemo } from "react";
import * as XLSX from "xlsx";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Search,
  Filter,
  Edit3,
  Check,
  X,
  AlertCircle,
  CheckCircle2,
  Clock,
  Brain,
  Trash2,
  ClipboardCheck,
  FileSpreadsheet,
  CheckSquare,
  Cpu,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface ProductItem {
  id: string;
  proveedor?: string;
  nit?: string;
  centroSuministrador?: string;
  name1: string;
  categoriaSugerida?: string;
  unspsc?: string;
  confianza?: number;
  comentario?: string;
  status?: "pending" | "suggested" | "approved" | "manual";
}

interface DataTableProps {
  data: ProductItem[];
  onUpdateItem: (id: string, updates: Partial<ProductItem>) => void;
  onRecalculateUnspsc?: (item: ProductItem) => void;
  onDeleteItem?: (id: string) => void;
}

const confidenceColors = {
  high: "bg-accent text-accent-foreground",
  medium: "bg-orange-100 text-orange-800",
  low: "bg-red-100 text-red-800",
};

const statusIcons = {
  pending: <Clock className="h-4 w-4 text-muted-foreground" />,
  suggested: <AlertCircle className="h-4 w-4 text-orange-500" />,
  approved: <CheckCircle2 className="h-4 w-4 text-accent" />,
  manual: <Edit3 className="h-4 w-4 text-blue-500" />,
};

// 🔹 Preguntas para calcular confianza
const PREGUNTAS = [
  { id: "P1", texto: "¿El proveedor tiene certificación vigente?", peso: 0.3 },
  { id: "P2", texto: "¿Entrega a tiempo?", peso: 0.4 },
  { id: "P3", texto: "¿Cumple con requisitos legales?", peso: 0.3 },
];

function clean(v: any): string {
  if (v === null || v === undefined) return "";
  const s = String(v).trim();
  if (["nan", "null", "none", "n/a", "undefined", ""].includes(s.toLowerCase())) return "";
  return s;
}

function percentConfidence(item: ProductItem): number | null {
  if (typeof item.confianza === "number") return Math.round(item.confianza * 100);
  return null;
}

function getConfidenceLevel(pct: number) {
  if (pct >= 80) return "high" as const;
  if (pct >= 60) return "medium" as const;
  return "low" as const;
}

export function DataTable({
  data,
  onUpdateItem,
  onRecalculateUnspsc,
  onDeleteItem,
}: DataTableProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [confidenceFilter, setConfidenceFilter] = useState<string>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Partial<ProductItem>>({});
  const [evaluatingId, setEvaluatingId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [calculatingAll, setCalculatingAll] = useState(false); // ✅ nuevo estado agregado

  // 🔍 Filtrado
  const filteredData = useMemo(() => {
    return data
      .filter((item) => clean(item.name1) !== "" && clean(item.name1) !== "(sin descripción)")
      .filter((item) => {
        const matchesSearch = Object.values(item).some((v) =>
          clean(v).toLowerCase().includes(searchTerm.toLowerCase())
        );
        const matchesStatus = statusFilter === "all" || item.status === statusFilter;
        const confPct = percentConfidence(item);
        const matchesConfidence =
          confidenceFilter === "all" ||
          (confPct !== null &&
            ((confidenceFilter === "high" && confPct >= 80) ||
              (confidenceFilter === "medium" && confPct >= 60 && confPct < 80) ||
              (confidenceFilter === "low" && confPct < 60)));
        return matchesSearch && matchesStatus && matchesConfidence;
      });
  }, [data, searchTerm, statusFilter, confidenceFilter]);
  // ✏️ Edición
  const startEdit = (item: ProductItem) => {
    setEditingId(item.id);
    const pct = percentConfidence(item);
    setEditValues({
      categoriaSugerida: item.categoriaSugerida ?? "",
      unspsc: item.unspsc ?? "",
      comentario: item.comentario ?? "",
      confianza: pct ? pct / 100 : item.confianza,
    });
  };

  const saveEdit = () => {
    if (!editingId) return;
    onUpdateItem(editingId, { ...editValues, status: "manual" });
    setEditingId(null);
    setEditValues({});
  };

  const cancelEdit = () => {
    setEditingId(null);
    setEditValues({});
  };

  // 📋 Calcular confianza
  const calcularConfianza = (respuestas: Record<string, boolean>): number => {
    let total = 0;
    PREGUNTAS.forEach((p) => {
      if (respuestas[p.id]) total += p.peso;
    });
    return Math.min(total, 1);
  };

  const guardarConfianza = (id: string) => {
    const nuevaConfianza = calcularConfianza(answers);
    onUpdateItem(id, {
      confianza: nuevaConfianza,
      comentario: `Confianza calculada: ${(nuevaConfianza * 100).toFixed(1)}%`,
    });
    setEvaluatingId(null);
    setAnswers({});
  };

  const handleDelete = (id: string) => {
    if (confirm("¿Deseas eliminar este registro?")) {
      onDeleteItem?.(id);
    }
  };

  const handleApprove = (id: string) => {
    onUpdateItem(id, { status: "approved", comentario: "Clasificación aprobada." });
  };

  // ✅ Aprobar todos los sugeridos
  const handleApproveAll = () => {
    const sugeridos = filteredData.filter((i) => i.status === "suggested");
    if (sugeridos.length === 0) {
      alert("No hay registros sugeridos para aprobar.");
      return;
    }
    sugeridos.forEach((i) =>
      onUpdateItem(i.id, {
        status: "approved",
        comentario: "Clasificación aprobada masivamente.",
      })
    );
  };

  // 🧠 Calcular UNSPSC de todos
  const handleRecalculateAll = async () => {
    if (!onRecalculateUnspsc) return;
    const pendientes = filteredData.filter(
      (i) => i.status === "manual" || i.status === "suggested" || i.status === "pending"
    );
    if (pendientes.length === 0) {
      alert("No hay registros pendientes para recalcular.");
      return;
    }
    if (!confirm(`¿Deseas recalcular UNSPSC para ${pendientes.length} productos?`)) return;

    setCalculatingAll(true);
    for (const item of pendientes) {
      await onRecalculateUnspsc(item);
    }
    setCalculatingAll(false);

    alert(`✅ Se recalcularon ${pendientes.length} productos correctamente.`);
  };

  // 🧮 Generar Reporte (Nuevo)
  const handleGenerateReport = async () => {
    const total = filteredData.length;
    const sugeridos = filteredData.filter((x) => x.status === "suggested").length;
    const aprobados = filteredData.filter((x) => x.status === "approved").length;
    const manuales = filteredData.filter((x) => x.status === "manual").length;
    const promedio =
      total > 0 ? filteredData.reduce((acc, i) => acc + (i.confianza || 0), 0) / total : 0;

    try {
      const res = await fetch("http://localhost:8000/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          total,
          sugeridos,
          aprobados,
          manuales,
          promedio,
        }),
      });

      if (!res.ok) throw new Error("No se pudo guardar el reporte");

      alert(
        `✅ Reporte generado correctamente\n\nTotal: ${total}\nSugeridos: ${sugeridos}\nAprobados: ${aprobados}\nManuales: ${manuales}\nPromedio confianza: ${(promedio * 100).toFixed(1)}%`
      );
    } catch (err: any) {
      alert("❌ Error generando reporte: " + err.message);
    }
  };

  // 📤 Exportar a Excel (.xlsx)
  const handleExportExcel = () => {
    if (filteredData.length === 0) return;

    const worksheet = XLSX.utils.json_to_sheet(
      filteredData.map((i) => ({
        Estado: i.status,
        Proveedor: clean(i.proveedor),
        NIT: clean(i.nit),
        "Descripción Principal": clean(i.name1),
        "Categoría Sugerida": clean(i.categoriaSugerida),
        "Código UNSPSC": clean(i.unspsc),
        "Nivel de Confianza": percentConfidence(i)
          ? `${percentConfidence(i)}%`
          : "",
        Comentario: clean(i.comentario),
      }))
    );

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Clasificación UNSPSC");

    XLSX.writeFile(
      workbook,
      `clasificacion_unspsc_${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };
  return (
    <div className="space-y-6 animate-fade-in">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span>Clasificación de Productos</span>

            <div className="flex gap-2">
              {filteredData.length > 0 && (
                <>
                  {/* ✅ Botón Aprobar Todos */}
                  <Button
                    size="sm"
                    onClick={handleApproveAll}
                    className="bg-green-500 hover:bg-green-600 text-white"
                  >
                    <CheckSquare className="h-4 w-4 mr-2" /> Aprobar todos
                  </Button>

                  {/* 🧠 Nuevo botón: Calcular UNSPSC de todos */}
                  {onRecalculateUnspsc && (
                    <Button
                      size="sm"
                      onClick={handleRecalculateAll}
                      disabled={calculatingAll}
                      className="bg-purple-500 hover:bg-purple-600 text-white"
                    >
                      <Cpu className="h-4 w-4 mr-2" />
                      {calculatingAll ? "Calculando..." : "Calcular UNSPSC de todos"}
                    </Button>
                  )}

                  {/* 📊 Generar Reporte */}
                  <Button
                    size="sm"
                    onClick={handleGenerateReport}
                    className="bg-blue-500 hover:bg-blue-600 text-white"
                  >
                    <ClipboardCheck className="h-4 w-4 mr-2" /> Generar Reporte
                  </Button>

                  {/* 📤 Exportar Excel */}
                  <Button
                    size="sm"
                    onClick={handleExportExcel}
                    className="bg-gradient-primary text-primary-foreground hover:opacity-90 transition"
                  >
                    <FileSpreadsheet className="h-4 w-4 mr-2" /> Exportar Excel
                  </Button>
                </>
              )}
            </div>
          </CardTitle>
        </CardHeader>

        <CardContent>
          {/* 🔍 Filtros */}
          <div className="flex flex-wrap gap-4 mb-6">
            <div className="flex-1 min-w-64 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar productos..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Estado" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los estados</SelectItem>
                <SelectItem value="pending">Pendiente</SelectItem>
                <SelectItem value="suggested">Sugerido</SelectItem>
                <SelectItem value="approved">Aprobado</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
              </SelectContent>
            </Select>

            <Select value={confidenceFilter} onValueChange={setConfidenceFilter}>
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Confianza" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los niveles</SelectItem>
                <SelectItem value="high">Alta (≥80%)</SelectItem>
                <SelectItem value="medium">Media (60–79%)</SelectItem>
                <SelectItem value="low">Baja (&lt;60%)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* 🧩 Tabla de resultados */}
          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Estado</TableHead>
                  <TableHead>Proveedor</TableHead>
                  <TableHead>Descripción Principal</TableHead>
                  <TableHead>Categoría Sugerida</TableHead>
                  <TableHead>Código UNSPSC</TableHead>
                  <TableHead>Confianza</TableHead>
                  <TableHead>Comentarios</TableHead>
                  <TableHead>Acciones</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {filteredData.map((item) => {
                  const confPct = percentConfidence(item);
                  const categoria = item.categoriaSugerida ?? "Sin resultado";
                  const unspsc = item.unspsc ?? "—";
                  const comment = item.comentario ?? "";
                  const confLevel = confPct ? getConfidenceLevel(confPct) : "low";

                  return (
                    <TableRow
                      key={item.id}
                      className="hover:bg-muted/30 transition-colors"
                    >
                      {/* Estado */}
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {statusIcons[item.status || "pending"]}
                          <span className="text-sm capitalize">
                            {item.status || "pending"}
                          </span>
                        </div>
                      </TableCell>

                      {/* Proveedor y NIT */}
                      <TableCell>
                        <div className="text-sm font-semibold">
                          <strong>NIT:</strong> {clean(item.nit) || "—"}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {clean(item.proveedor) || "Sin proveedor"}
                        </div>
                      </TableCell>

                      {/* Descripción */}
                      <TableCell>
                        <span className="font-medium">
                          {clean(item.name1) || "—"}
                        </span>
                      </TableCell>

                      {/* Categoría sugerida */}
                      <TableCell>
                        {editingId === item.id ? (
                          <Input
                            value={editValues.categoriaSugerida ?? categoria ?? ""}
                            onChange={(e) =>
                              setEditValues((prev) => ({
                                ...prev,
                                categoriaSugerida: e.target.value,
                              }))
                            }
                          />
                        ) : (
                          categoria
                        )}
                      </TableCell>

                      {/* Código UNSPSC */}
                      <TableCell>
                        {editingId === item.id ? (
                          <Input
                            value={editValues.unspsc ?? unspsc ?? ""}
                            onChange={(e) =>
                              setEditValues((prev) => ({
                                ...prev,
                                unspsc: e.target.value,
                              }))
                            }
                          />
                        ) : (
                          <span className="font-mono text-sm">{unspsc}</span>
                        )}
                      </TableCell>

                      {/* Nivel de confianza */}
                      <TableCell>
                        {editingId === item.id ? (
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            value={
                              editValues.confianza
                                ? Math.round(editValues.confianza * 100)
                                : confPct ?? 0
                            }
                            onChange={(e) =>
                              setEditValues((prev) => ({
                                ...prev,
                                confianza: Number(e.target.value) / 100,
                              }))
                            }
                          />
                        ) : (
                          <Badge className={cn(confidenceColors[confLevel])}>
                            {confPct === null ? "—" : `${confPct}%`}
                          </Badge>
                        )}
                      </TableCell>
                      {/* Comentarios */}
                      <TableCell>
                        {editingId === item.id ? (
                          <Textarea
                            value={editValues.comentario ?? comment ?? ""}
                            onChange={(e) =>
                              setEditValues((prev) => ({
                                ...prev,
                                comentario: e.target.value,
                              }))
                            }
                          />
                        ) : (
                          comment || "Sin comentarios"
                        )}
                      </TableCell>

                      {/* Acciones */}
                      <TableCell>
                        {editingId === item.id ? (
                          <div className="flex gap-2">
                            <Button size="sm" onClick={saveEdit} className="bg-accent">
                              <Check className="h-4 w-4" />
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={cancelEdit}
                            >
                              <X className="h-4 w-4" />
                            </Button>
                          </div>
                        ) : (
                          <div className="flex gap-2">
                            {/* ✏️ Editar */}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => startEdit(item)}
                            >
                              <Edit3 className="h-4 w-4" />
                            </Button>

                            {/* 📋 Evaluar confianza */}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setEvaluatingId(item.id)}
                            >
                              <ClipboardCheck className="h-4 w-4" />
                            </Button>

                            {/* 🧠 Recalcular UNSPSC */}
                            {onRecalculateUnspsc && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="bg-blue-50 hover:bg-blue-100 text-blue-700"
                                onClick={() => onRecalculateUnspsc(item)}
                              >
                                <Brain className="h-4 w-4" />
                              </Button>
                            )}

                            {/* ✅ Aprobar */}
                            <Button
                              size="sm"
                              className="bg-green-500 hover:bg-green-600 text-white"
                              onClick={() => handleApprove(item.id)}
                            >
                              <CheckCircle2 className="h-4 w-4" />
                            </Button>

                            {/* 🗑️ Eliminar */}
                            {onDeleteItem && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="bg-red-50 hover:bg-red-100 text-red-700"
                                onClick={() => handleDelete(item.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        )}

                        {/* 🧩 Evaluar confianza */}
                        {evaluatingId === item.id && (
                          <div className="mt-3 p-3 border rounded-lg bg-muted/50 text-sm">
                            <p className="font-semibold mb-2">Evaluar Confianza</p>
                            {PREGUNTAS.map((p) => (
                              <label
                                key={p.id}
                                className="flex items-center gap-2 mb-1"
                              >
                                <input
                                  type="checkbox"
                                  checked={answers[p.id] || false}
                                  onChange={(e) =>
                                    setAnswers({
                                      ...answers,
                                      [p.id]: e.target.checked,
                                    })
                                  }
                                />
                                {p.texto}
                              </label>
                            ))}

                            <div className="flex justify-end gap-2 mt-3">
                              <Button
                                size="sm"
                                onClick={() => guardarConfianza(item.id)}
                              >
                                Guardar
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => setEvaluatingId(null)}
                              >
                                Cancelar
                              </Button>
                            </div>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          {/* 🚫 Sin resultados */}
          {filteredData.length === 0 && (
            <div className="text-center py-12">
              <Filter className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <p className="text-lg font-medium">No se encontraron resultados</p>
              <p className="text-muted-foreground">
                Intenta ajustar los filtros o revisar el archivo cargado
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
