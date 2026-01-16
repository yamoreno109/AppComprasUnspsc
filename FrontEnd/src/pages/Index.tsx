import { useState, useMemo } from "react";
import { FileUpload } from "@/components/ui/file-upload";
import { DataTable } from "@/components/data-table";
import { searchUnspsc } from "@/services/classifier";
import * as XLSX from "xlsx";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  FileSpreadsheet,
  Brain,
  BarChart3,
  Settings,
  Upload,
  Sparkles,
  Info,
  CheckCircle2,
  AlertTriangle,
  Clock,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

type ViewItem = {
  id: string;
  proveedor: string;
  nit?: string;
  centroSuministrador?: string;
  name1: string;
  categoriaSugerida?: string;
  unspsc?: string;
  score?: number;
  confianza?: number;
  comentario?: string;
  status?: "pending" | "suggested" | "approved" | "manual";
};

// 🔹 Limpieza segura
const cleanValue = (v: any): string => {
  if (v === null || v === undefined) return "";
  return String(v).trim();
};

const Index = () => {
  const [currentData, setCurrentData] = useState<ViewItem[]>([]);
  const [activeTab, setActiveTab] =
    useState<"upload" | "process" | "review">("upload");
  const [hasUploadedFile, setHasUploadedFile] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);

  const [showReports, setShowReports] = useState(false);
  const [reports, setReports] = useState<any[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);

  const kpis = useMemo(() => {
    const total = currentData.length;
    const sugeridos = currentData.filter((r) => r.status === "suggested").length;
    const aprobados = currentData.filter((r) => r.status === "approved").length;
    const manuales = currentData.filter((r) => r.status === "manual").length;
    const promedio =
      total > 0
        ? (
            currentData.reduce((acc, i) => acc + (i.confianza || 0), 0) / total
          ).toFixed(2)
        : "0.00";
    return { total, sugeridos, aprobados, manuales, promedio };
  }, [currentData]);

  const handleFileUpload = (file: File) => {
    setUploadedFile(file);
    setHasUploadedFile(true);
    setActiveTab("process");
    toast({ title: "Archivo cargado exitosamente", description: file.name });
  };

  /** 🧠 Clasificación UNSPSC */
  async function runUnspscClassification() {
    if (!uploadedFile) {
      toast({
        title: "Falta archivo",
        description: "Primero carga un archivo Excel o CSV.",
      });
      return;
    }

    setLoading(true);
    try {
      const data = await uploadedFile.arrayBuffer();
      const workbook = XLSX.read(data);
      const sheetName = workbook.SheetNames[0];
      const sheet = XLSX.utils.sheet_to_json<any>(workbook.Sheets[sheetName]);
      if (!sheet.length) throw new Error("El archivo está vacío.");

      const lowerHeaders = Object.keys(sheet[0]).map((k) => k.toLowerCase());
      const yaClasificado =
        lowerHeaders.includes("categoría de compra sugerida") ||
        lowerHeaders.includes("categoria de compra sugerida") ||
        lowerHeaders.includes("codigo unspsc sugerido") ||
        lowerHeaders.includes("código unspsc sugerido") ||
        lowerHeaders.includes("nivel de confianza") ||
        lowerHeaders.includes("confianza") ||
        lowerHeaders.includes("comentario") ||
        lowerHeaders.includes("estado");

      // 🧩 Si el archivo ya fue clasificado (exportado del sistema)
      if (yaClasificado) {
        const cargado = sheet.map((row: any, i: number) => {
          const normalized: Record<string, any> = {};
          Object.keys(row).forEach((k) => {
            normalized[
              k
                .trim()
                .toLowerCase()
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
            ] = row[k];
          });

          // 🧮 Confianza normalizada (acepta % o decimal)
          let confRaw = String(
            normalized["nivel de confianza"] || normalized["confianza"] || ""
          ).trim();
          if (confRaw.endsWith("%")) confRaw = confRaw.replace("%", "");
          let confianza = parseFloat(confRaw.replace(",", "."));
          if (confianza > 1) confianza = confianza / 100;
          if (isNaN(confianza)) confianza = 0;

          const categoria =
            normalized["categoria de compra sugerida"] ||
            normalized["categoria sugerida"] ||
            "";
          const unspsc =
            normalized["codigo unspsc sugerido"] ||
            normalized["codigo unspsc"] ||
            "";
          const comentario =
            normalized["comentario"] ||
            normalized["observacion"] ||
            normalized["observaciones"] ||
            "";

          let estadoTexto =
            (normalized["estado"] || normalized["status"] || "").toString().toLowerCase();
          let status: "approved" | "suggested" | "manual";

          if (estadoTexto.includes("aprob")) status = "approved";
          else if (estadoTexto.includes("suger")) status = "suggested";
          else if (estadoTexto.includes("manual")) status = "manual";
          else if (confianza >= 0.7) status = "approved";
          else if (confianza > 0) status = "suggested";
          else status = "manual";

          return {
            id: String(i + 1),
            proveedor:
              normalized["proveedor"] ||
              normalized["proveedor/centro suministrador"] ||
              normalized["centro suministrador"] ||
              normalized["suministrador"] ||
              "",
            nit: normalized["nit"] || "",
            name1:
              normalized["producto"] ||
              normalized["descripcion principal"] ||
              normalized["name 1"] ||
              "",
            categoriaSugerida: categoria,
            unspsc,
            confianza: isNaN(confianza) ? 0 : confianza,
            comentario,
            status,
          };
        });

        setCurrentData(cargado);
        setActiveTab("review");

        const aprobados = cargado.filter((x) => x.status === "approved").length;
        const total = cargado.length;

        if (aprobados > 0 && aprobados < total) {
          toast({
            title: "Archivo parcialmente aprobado",
            description: `${aprobados} de ${total} registros están aprobados. Puedes revisar y aprobar los faltantes.`,
            action: (
              <Button
                variant="default"
                size="sm"
                onClick={() => setActiveTab("review")}
              >
                Revisar faltantes
              </Button>
            ),
          });
        } else {
          toast({
            title: "Archivo ya clasificado",
            description: `Se detectó un archivo previamente procesado (${cargado.length} registros).`,
          });
        }
        return;
      }

      // 🧠 Archivos NUEVOS (sin clasificación previa)
      const processed: ViewItem[] = [];

      for (let i = 0; i < sheet.length; i++) {
        const row = sheet[i];
        const normalized: Record<string, any> = {};
        Object.keys(row).forEach((k) => {
          normalized[k.trim().toLowerCase()] = row[k];
        });

        const name1 = cleanValue(
          normalized["producto"] ||
            normalized["descripcion principal"] ||
            normalized["descripción principal"] ||
            normalized["nombre"]
        );
        if (!name1) continue;

        const proveedor = cleanValue(
          normalized["proveedor"] ||
            normalized["proveedor/centro suministrador"] ||
            normalized["centro suministrador"] ||
            normalized["suministrador"] ||
            normalized["nombre proveedor"]
        );

        const nit = cleanValue(
          normalized["nit"] ||
            normalized["número de identificación"] ||
            normalized["numero de identificacion"]
        );
        if (!proveedor || !nit) continue;

        const res = await searchUnspsc(name1, "bert", 1);
        const best = res.results?.[0] ?? null;

        processed.push({
          id: String(i + 1),
          proveedor,
          nit,
          name1,
          categoriaSugerida: best?.title ?? "Sin resultado",
          unspsc: best?.code ?? "",
          score: best?.score ?? 0,
          confianza: best?.score ?? 0.75,
          comentario: best
            ? "Clasificación sugerida automáticamente. Verificar antes de aprobar."
            : "Producto sin coincidencia automática. Revisión requerida.",
          status: best ? "suggested" : "manual",
        });
      }

      const cleanData = processed.filter(
        (x) =>
          cleanValue(x.name1) !== "" &&
          cleanValue(x.proveedor) !== "" &&
          cleanValue(x.nit) !== ""
      );

      setCurrentData(cleanData);
      setActiveTab("review");

      toast({
        title: "Clasificación completada",
        description: `Se procesaron ${cleanData.length} productos válidos.`,
      });

      try {
        await fetch("http://localhost:8000/api/report", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            total: cleanData.length,
            sugeridos: cleanData.filter((x) => x.status === "suggested").length,
            aprobados: cleanData.filter((x) => x.status === "approved").length,
            manuales: cleanData.filter((x) => x.status === "manual").length,
            promedio:
              cleanData.length > 0
                ? cleanData.reduce((acc, i) => acc + (i.confianza || 0), 0) /
                  cleanData.length
                : 0,
          }),
        });
      } catch (err) {
        console.warn("No se pudo guardar el reporte:", err);
      }
    } catch (e: any) {
      toast({
        title: "Error procesando archivo",
        description: e.message || "No se pudo calcular UNSPSC.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  }

  /** 🔁 Recalcular UNSPSC */
  async function handleRecalculateUnspsc(item: ViewItem) {
    try {
      const res = await searchUnspsc(item.name1, "bert", 1);
      const top = res.results?.[0];
      if (top) {
        setCurrentData((prev) =>
          prev.map((i) =>
            i.id === item.id
              ? {
                  ...i,
                  unspsc: top.code,
                  categoriaSugerida: top.title,
                  score: top.score,
                  comentario: "Clasificación recalculada. Verificar antes de aprobar.",
                  status: "suggested",
                }
              : i
          )
        );
        toast({
          title: "UNSPSC actualizado",
          description: `${item.name1} → ${top.title} (${top.code})`,
        });
      }
    } catch (e: any) {
      toast({
        title: "Error en búsqueda",
        description: e.message,
        variant: "destructive",
      });
    }
  }

  // 🆕 Cargar reportes históricos
  async function loadReports() {
    setLoadingReports(true);
    try {
      const res = await fetch("http://localhost:8000/api/reports");
      if (!res.ok) throw new Error("No se pudo obtener los reportes");
      const data = await res.json();
      setReports(data);
    } catch (e: any) {
      toast({
        title: "Error cargando reportes",
        description: e.message,
        variant: "destructive",
      });
    } finally {
      setLoadingReports(false);
    }
  }

  const handleDeleteItem = (id: string) =>
    setCurrentData((prev) => prev.filter((i) => i.id !== id));

  const handleUpdateItem = (id: string, updates: Partial<ViewItem>) => {
    setCurrentData((prev) =>
      prev.map((i) => (i.id === id ? { ...i, ...updates } : i))
    );
  };

  return (
    <div className="min-h-screen bg-gradient-background">
      {/* HEADER */}
      <header className="border-b bg-card/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="container mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-primary p-2 rounded-lg">
              <Brain className="h-8 w-8 text-primary-foreground" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">Clasificador de Proveedores</h1>
              <p className="text-sm text-muted-foreground">
                Sistema de clasificación automática UNSPSC
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShowReports(true);
                loadReports();
              }}
            >
              <BarChart3 className="h-4 w-4 mr-2" /> Reportes
            </Button>
            <Button variant="outline" size="sm">
              <Settings className="h-4 w-4 mr-2" /> Configuración
            </Button>
          </div>
        </div>
      </header>

      {/* BODY */}
      <div className="container mx-auto px-6 py-8">
        {!hasUploadedFile && (
          <div className="text-center mb-8 animate-fade-in">
            <div className="bg-gradient-primary p-8 rounded-2xl text-primary-foreground mb-6 shadow-glow">
              <Sparkles className="h-16 w-16 mx-auto mb-4" />
              <h2 className="text-3xl font-bold mb-2">
                Bienvenido al Clasificador de Proveedores
              </h2>
              <p className="text-lg opacity-90 mb-6">
                Sube tu archivo Excel o CSV y el sistema sugerirá la categoría y código
                UNSPSC usando IA.
              </p>
            </div>
          </div>
        )}

        {/* KPIs */}
        {currentData.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 mb-8 animate-fade-in">
            <Card className="text-center">
              <CardContent className="pt-6">
                <p className="text-muted-foreground text-sm">Total productos</p>
                <p className="text-2xl font-bold">{kpis.total}</p>
              </CardContent>
            </Card>
            <Card className="text-center">
              <CardContent className="pt-6">
                <p className="flex justify-center items-center gap-1 text-sm text-muted-foreground">
                  <AlertTriangle className="h-4 w-4 text-orange-500" /> Sugeridos
                </p>
                <p className="text-2xl font-bold text-orange-600">{kpis.sugeridos}</p>
              </CardContent>
            </Card>
            <Card className="text-center">
              <CardContent className="pt-6">
                <p className="flex justify-center items-center gap-1 text-sm text-muted-foreground">
                  <CheckCircle2 className="h-4 w-4 text-green-500" /> Aprobados
                </p>
                <p className="text-2xl font-bold text-green-600">{kpis.aprobados}</p>
              </CardContent>
            </Card>
            <Card className="text-center">
              <CardContent className="pt-6">
                <p className="flex justify-center items-center gap-1 text-sm text-muted-foreground">
                  <Clock className="h-4 w-4 text-blue-500" /> Manuales
                </p>
                <p className="text-2xl font-bold text-blue-600">{kpis.manuales}</p>
                <p className="text-xs mt-1 text-muted-foreground">
                  Confianza promedio: {kpis.promedio}
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)}>
          <TabsList className="grid grid-cols-3 bg-card shadow-card mb-6">
            <TabsTrigger value="upload">
              <Upload className="h-4 w-4 mr-2" /> Cargar Archivo
            </TabsTrigger>
            <TabsTrigger value="process" disabled={!hasUploadedFile}>
              <Brain className="h-4 w-4 mr-2" /> Calcular UNSPSC
            </TabsTrigger>
            <TabsTrigger value="review" disabled={currentData.length === 0}>
              <FileSpreadsheet className="h-4 w-4 mr-2" /> Revisar y Exportar
            </TabsTrigger>
          </TabsList>

          <TabsContent value="upload">
            <Card className="shadow-card">
              <CardHeader>
                <CardTitle>
                  <Upload className="h-5 w-5 mr-2 text-primary" /> Carga de Archivos
                </CardTitle>
              </CardHeader>
              <CardContent>
                <FileUpload onFileUpload={handleFileUpload} />

                <div className="mt-6 border-t pt-4 text-left text-sm text-muted-foreground">
                  <div className="flex items-center gap-2 mb-2">
                    <Info className="h-4 w-4 text-primary" />
                    <span className="font-semibold text-foreground">
                      Campos requeridos:
                    </span>
                  </div>
                  <ul className="list-disc list-inside space-y-1">
                    <li>NIT</li>
                    <li>Proveedor/Centro suministrador</li>
                    <li>Producto</li>
                    <li>Categoría</li>
                    <li>Categoría de compra sugerida</li>
                    <li>Código UNSPSC sugerido</li>
                    <li>Nivel de confianza</li>
                    <li>Comentario</li>
                  </ul>
                  <div className="mt-3 bg-muted/50 p-3 rounded-md">
                    <p>
                      <strong>Obligatorios:</strong> NIT, Proveedor/Centro suministrador,
                      Producto y Categoría.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="process">
            <Card className="shadow-card">
              <CardHeader>
                <CardTitle>
                  <Brain className="h-5 w-5 mr-2 text-primary" /> Procesamiento
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Button
                  onClick={runUnspscClassification}
                  disabled={!uploadedFile || loading}
                >
                  {loading ? "Procesando..." : "Ejecutar cálculo UNSPSC"}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="review">
            {currentData.length > 0 && (
              <DataTable
                data={currentData as any}
                onUpdateItem={handleUpdateItem as any}
                onRecalculateUnspsc={handleRecalculateUnspsc}
                onDeleteItem={handleDeleteItem}
              />
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* 🆕 Modal de Reportes */}
      <Dialog open={showReports} onOpenChange={setShowReports}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              Historial de Reportes
            </DialogTitle>
          </DialogHeader>

          {loadingReports ? (
            <p className="text-center py-6 text-muted-foreground">
              Cargando reportes...
            </p>
          ) : reports.length === 0 ? (
            <p className="text-center py-6 text-muted-foreground">
              No hay reportes guardados aún.
            </p>
          ) : (
            <div className="border rounded-lg mt-3">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/40">
                    <TableHead>Fecha</TableHead>
                    <TableHead>Total</TableHead>
                    <TableHead>Sugeridos</TableHead>
                    <TableHead>Aprobados</TableHead>
                    <TableHead>Manuales</TableHead>
                    <TableHead>Promedio Confianza</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reports.map((r, i) => (
                    <TableRow key={i}>
                      <TableCell className="font-mono text-xs">
                        {new Date(r.timestamp).toLocaleString("es-CO")}
                      </TableCell>
                      <TableCell>{r.total}</TableCell>
                      <TableCell className="text-orange-600 font-medium">
                        {r.sugeridos}
                      </TableCell>
                      <TableCell className="text-green-600 font-medium">
                        {r.aprobados}
                      </TableCell>
                      <TableCell className="text-blue-600 font-medium">
                        {r.manuales}
                      </TableCell>
                      <TableCell>{(r.promedio * 100).toFixed(1)}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Index;
