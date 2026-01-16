import React from "react";
import { Question, Answer, ProviderInfo } from "@/types/confidence";
import { fetchQuestions, postConfidence } from "@/api/confidence";

import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  provider?: ProviderInfo;
  onScore: (scorePct: number, response: any) => void;
};

export default function ProviderConfidenceDialog({ open, onOpenChange, provider, onScore }: Props) {
  const [loading, setLoading] = React.useState(false);
  const [questions, setQuestions] = React.useState<Question[]>([]);
  const [answers, setAnswers] = React.useState<Record<string, any>>({});
  const [notes, setNotes] = React.useState<string>("");

  React.useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        const qs = await fetchQuestions();
        setQuestions(qs);
      } catch (e) {
        console.error(e);
      }
    })();
  }, [open]);

  const setAnswer = (id: string, value: any) => {
    setAnswers(prev => ({ ...prev, [id]: value }));
  };

  const handleSubmit = async () => {
    setLoading(true);
    try {
      const payload = {
        provider: provider ?? {},
        answers: Object.entries(answers).map(([id, value]) => ({ id, value })) as Answer[],
      };
      const res = await postConfidence(payload);
      onScore(res.score_0_100, res);
      onOpenChange(false);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Calcular confianza del proveedor</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 max-h-[65vh] overflow-y-auto pr-1">
          {questions.map(q => (
            <div key={q.id} className="space-y-2">
              <Label className="font-medium">
                {q.text} {q.help ? <span className="text-xs text-muted-foreground ml-2">{q.help}</span> : null}
              </Label>

              {q.type === "boolean" && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    checked={!!answers[q.id]}
                    onCheckedChange={(v: boolean) => setAnswer(q.id, !!v)}
                  />
                  <span>Sí</span>
                </div>
              )}

              {q.type === "number" && (
                <Input
                  type="number"
                  placeholder="0"
                  value={answers[q.id] ?? ""}
                  onChange={(e) => setAnswer(q.id, e.target.value === "" ? null : Number(e.target.value))}
                />
              )}

              {q.type === "select" && (
                <Select
                  onValueChange={(v) => setAnswer(q.id, v)}
                  value={answers[q.id] ?? ""}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Selecciona una opción" />
                  </SelectTrigger>
                  <SelectContent>
                    {q.options?.map(opt => (
                      <SelectItem key={opt.value} value={opt.value}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {q.type === "multiselect" && (
                <div className="grid grid-cols-2 gap-2">
                  {q.options?.map(opt => {
                    const arr: string[] = Array.isArray(answers[q.id]) ? answers[q.id] : [];
                    const checked = arr.includes(opt.value);
                    return (
                      <label key={opt.value} className="flex items-center gap-2">
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(v: boolean) => {
                            const set = new Set(arr);
                            if (v) set.add(opt.value); else set.delete(opt.value);
                            setAnswer(q.id, Array.from(set));
                          }}
                        />
                        <span>{opt.label}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          <div className="space-y-2">
            <Label>Notas (opcional)</Label>
            <Textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Observaciones de auditoría, evidencias, etc."
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={handleSubmit} disabled={loading}>
            {loading ? "Calculando..." : "Calcular confianza"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
