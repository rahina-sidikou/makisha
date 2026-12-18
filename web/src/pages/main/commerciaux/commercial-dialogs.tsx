import { CompteFormDialog } from "@/components/shared/comptes/compte-form-dialog";
import { CorbeilleDialog } from "@/components/shared/comptes/corbeille-dialog";
import { MotDePasseDialog } from "@/components/shared/comptes/mot-de-passe-dialog";
import { StatutDialog } from "@/components/shared/comptes/statut-dialog";
import {
  versCompteCible,
  type Commercial,
  type Responsable,
  type Zone,
} from "@/lib/comptes";
import type { CommercialAction } from "./data";
import { ObjectifsDialog } from "./objectifs-dialog";
import { ReattributionDialog } from "./reattribution-dialog";

interface CommercialDialogsProps {
  /** Action demandée. Conservée après la fermeture, le temps de l'animation. */
  action: CommercialAction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commerciaux: Commercial[];
  zones: Zone[];
  responsables: Responsable[];
  /** Quelque chose a changé : la page relit ses données. */
  onChanged: () => void;
}

const ROLES_COMMERCIAL = ["commercial"] as const;

/** Les fenêtres des actions sur un commercial, pour la liste et pour la fiche. */
export function CommercialDialogs({
  action,
  open,
  onOpenChange,
  commerciaux,
  zones,
  responsables,
  onChanged,
}: CommercialDialogsProps) {
  const type = action?.type;
  const commercial =
    action && action.type !== "create" ? action.commercial : null;
  const compte = commercial ? versCompteCible(commercial) : null;

  return (
    <>
      <CompteFormDialog
        open={open && (type === "create" || type === "edit")}
        onOpenChange={onOpenChange}
        compte={type === "edit" ? compte : null}
        roles={ROLES_COMMERCIAL}
        zones={zones}
        responsables={responsables}
        onSaved={onChanged}
      />
      <ObjectifsDialog
        open={open && type === "objectifs"}
        onOpenChange={onOpenChange}
        commercial={commercial}
        onDone={onChanged}
      />
      <ReattributionDialog
        open={open && type === "reattribuer"}
        onOpenChange={onOpenChange}
        commercial={commercial}
        commerciaux={commerciaux}
        onDone={onChanged}
      />
      <MotDePasseDialog
        open={open && type === "motDePasse"}
        onOpenChange={onOpenChange}
        compte={compte}
        onDone={onChanged}
      />
      <StatutDialog
        open={open && type === "statut"}
        onOpenChange={onOpenChange}
        compte={compte}
        commercial={commercial}
        onDone={onChanged}
      />
      <CorbeilleDialog
        open={open && type === "corbeille"}
        onOpenChange={onOpenChange}
        compte={compte}
        onDone={onChanged}
      />
    </>
  );
}
