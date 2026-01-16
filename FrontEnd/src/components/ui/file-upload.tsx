import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Upload, FileSpreadsheet, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface FileUploadProps {
  onFileUpload: (file: File | null) => void; // 🔹 Permitir también null
  accept?: string;
  maxSize?: number;
  className?: string;
}

export function FileUpload({
  onFileUpload,
  accept = ".xlsx,.xls,.csv",
  maxSize = 10 * 1024 * 1024, // 10 MB
  className,
}: FileUploadProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  /** 🎯 Evento: arrastrar archivo encima */
  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  /** 🎯 Evento: salir del área de drop */
  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  }, []);

  /** 📥 Evento: soltar archivo en el área */
  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);

      const files = Array.from(e.dataTransfer.files);
      const file = files[0];

      if (file && file.size <= maxSize) {
        console.log("📁 Archivo detectado (drag & drop):", file.name);
        setUploadedFile(file);
        onFileUpload(file); // 🔹 Notificar al componente padre (Index)
      }
    },
    [maxSize, onFileUpload]
  );

  /** 📂 Evento: seleccionar archivo mediante input */
  const handleFileSelect = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file && file.size <= maxSize) {
        console.log("📁 Archivo detectado (selector):", file.name);
        setUploadedFile(file);
        onFileUpload(file); // 🔹 Notificar al componente padre
      }
    },
    [maxSize, onFileUpload]
  );

  /** ❌ Evento: eliminar archivo cargado */
  const removeFile = useCallback(() => {
    console.log("🗑️ Archivo eliminado");
    setUploadedFile(null);
    onFileUpload(null); // 🔹 Notificar al componente padre que ya no hay archivo
  }, [onFileUpload]);

  return (
    <Card
      className={cn(
        "relative border-2 border-dashed transition-all duration-300",
        isDragOver
          ? "border-primary bg-primary/5 shadow-glow"
          : "border-border hover:border-primary/50",
        className
      )}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className="p-8 text-center">
        {uploadedFile ? (
          <div className="animate-fade-in">
            <div className="flex items-center justify-center gap-3 mb-4">
              <FileSpreadsheet className="h-12 w-12 text-accent" />
              <div>
                <p className="font-semibold text-lg">{uploadedFile.name}</p>
                <p className="text-sm text-muted-foreground">
                  {(uploadedFile.size / 1024 / 1024).toFixed(2)} MB
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={removeFile}
                className="ml-2 hover:bg-red-100 text-red-600"
                title="Eliminar archivo"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <p className="text-sm text-muted-foreground">
              Archivo cargado exitosamente. Puedes cargar otro archivo si lo deseas.
            </p>
          </div>
        ) : (
          <div className="animate-slide-in">
            <Upload className="h-16 w-16 text-primary mx-auto mb-6" />
            <h3 className="text-xl font-semibold mb-2">Cargar archivo de productos</h3>
            <p className="text-muted-foreground mb-6">
              Arrastra y suelta tu archivo aquí o haz clic para seleccionar
            </p>
            <p className="text-sm text-muted-foreground mb-6">
              Formatos soportados: Excel (.xlsx, .xls) y CSV
              <br />
              Tamaño máximo: {(maxSize / 1024 / 1024).toFixed(0)} MB
            </p>
            <input
              type="file"
              accept={accept}
              onChange={handleFileSelect}
              className="hidden"
              id="file-upload"
            />
            <Button
              asChild
              variant="outline"
              className="bg-gradient-primary text-primary-foreground border-0 hover:shadow-elegant"
            >
              <label htmlFor="file-upload" className="cursor-pointer">
                Seleccionar archivo
              </label>
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
