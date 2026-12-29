import type { Zone } from "@/lib/comptes";
import type { CommercialChoix, Revendeur } from "@/lib/revendeurs";
import { ConfirmationDialog, type Confirmation } from "./confirmation-dialog";
import type { RevendeurAction } from "./data";
import { ImportDialog } from "./import-dialog";
import { LienConsultationDialog } from "./lien-consultation-dialog";
import { PositionDialog } from "./position-dialog";
import { RevendeurFormDialog } from "./revendeur-form-dialog";

interface RevendeurDialogsProps {
  action: RevendeurAction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revendeurs: Revendeur[];
  zones: Zone[];
  commerciaux: CommercialChoix[];
  onChanged: () => void;
}

const CONFIRMATIONS: readonly string[] = ["suspendre", "lever", "corbeille", "restaurer"];

/** Toutes les fenêtres d'action sur un revendeur, pilotées par une seule action. */
export function RevendeurDialogs({
  action,
  open,
  onOpenChange,
  revendeurs,
  zones,
  commerciaux,
  onChanged,
}: RevendeurDialogsProps) {
  const type = action?.type;
  const revendeur = action && "revendeur" in action ? action.revendeur : null;

  return (
    <>
      <RevendeurFormDialog
        open={open && (type === "create" || type === "edit")}
        onOpenChange={onOpenChange}
        revendeur={type === "edit" ? revendeur : null}
        zones={zones}
        commerciaux={commerciaux}
        onSaved={onChanged}
      />
      <PositionDialog
        open={open && type === "position"}
        onOpenChange={onOpenChange}
        revendeur={revendeur}
        onSaved={onChanged}
      />
      <LienConsultationDialog
        open={open && type === "consultation"}
        onOpenChange={onOpenChange}
        revendeur={revendeur}
      />
      <ConfirmationDialog
        open={open && type !== undefined && CONFIRMATIONS.includes(type)}
        onOpenChange={onOpenChange}
        type={type && CONFIRMATIONS.includes(type) ? (type as Confirmation) : null}
        revendeur={revendeur}
        onDone={onChanged}
      />
      <ImportDialog
        open={open && type === "import"}
        onOpenChange={onOpenChange}
        revendeurs={revendeurs}
        zones={zones}
        commerciaux={commerciaux}
        onDone={onChanged}
      />
    </>
  );
}
