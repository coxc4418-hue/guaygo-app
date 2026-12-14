import { useState } from "react";
import { toast } from "sonner";
import { REPORT_REASONS } from "@shared/game";
import { report } from "@/lib/actions";
import { cn, errMsg } from "@/lib/utils";
import { Button, Sheet, Textarea } from "./ui";

/** targetId: user id, "leagueId/completionId", "conversationId/messageId" or trackId. */
export function ReportSheet({ open, onClose, targetType, targetId }: { open: boolean; onClose: () => void; targetType: "user" | "completion" | "message" | "track"; targetId: string }) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      await report(targetType, targetId, details.trim() ? `${reason}: ${details.trim()}` : reason);
      toast.success("Gracias. Nuestro equipo revisará el reporte.");
      onClose();
      setDetails("");
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title="Reportar">
      <p className="text-muted text-sm mb-4">¿Qué está pasando? Los reportes son anónimos.</p>
      <div className="flex flex-col gap-2">
        {REPORT_REASONS.map((r) => (
          <button key={r} onClick={() => setReason(r)} className={cn("tap text-left h-12 px-4 rounded-2xl font-medium border-2 transition", reason === r ? "border-brand-500 bg-brand-50 text-brand-700" : "border-transparent bg-white")}>
            {r}
          </button>
        ))}
      </div>
      <Textarea className="mt-3" rows={3} maxLength={500} placeholder="Detalles (opcional)" value={details} onChange={(e) => setDetails(e.target.value)} />
      <Button className="w-full mt-4" variant="danger" loading={busy} onClick={send}>Enviar reporte</Button>
    </Sheet>
  );
}
