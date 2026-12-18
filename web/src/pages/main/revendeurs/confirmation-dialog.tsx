import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import {
  changerStatut,
  mettreALaCorbeille,
  type Echec,
  type Revendeur,
} from "@/lib/revendeurs";
import { useState } from "react";

export type Confirmation = "suspendre" | "lever" | "corbeille" | "restaurer";

interface ConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  type: Confirmation | null;
  revendeur: Revendeur | null;
  onDone: () => void;
}

const executer = (type: Confirmation, id: string) => {
  switch (type) {
    case "suspendre":
      return changerStatut(id, "suspendu");
    case "lever":
      return changerStatut(id, "actif");
    case "corbeille":
      return mettreALaCorbeille(id, true);
    case "restaurer":
      return mettreALaCorbeille(id, false);
  }
};

/** Suspendre, lever la suspension, mettre à la corbeille ou restaurer : on confirme d'abord. */
export function ConfirmationDialog({
  open,
  onOpenChange,
  type,
  revendeur,
  onDone,
}: ConfirmationDialogProps) {
  const t = useTranslations("revendeurs.confirmations");
  const tRoot = useTranslations("revendeurs");
  const tCommon = useTranslations("common");
  const [echec, setEchec] = useState<Echec | null>(null);
  const [enCours, setEnCours] = useState(false);

  const confirmer = async () => {
    if (!type || !revendeur) return;
    setEnCours(true);
    setEchec(null);
    const result = await executer(type, revendeur.id);
    setEnCours(false);
    if (result) {
      setEchec(result);
      return;
    }
    onDone();
    onOpenChange(false);
  };

  const destructive = type === "suspendre" || type === "corbeille";

  return (
    <Dialog
      open={open}
      onOpenChange={(suivant) => {
        if (!suivant) setEchec(null);
        onOpenChange(suivant);
      }}
    >
      <DialogContent className="sm:max-w-md">
        {type && revendeur && (
          <>
            <DialogHeader>
              <DialogTitle>{t(`${type}.title`, { nom: revendeur.nom })}</DialogTitle>
              <DialogDescription>{t(`${type}.description`)}</DialogDescription>
            </DialogHeader>

            {echec && (
              <Alert variant="destructive">
                <OctagonAlertIcon />
                <AlertDescription className="text-gray-700 dark:text-gray-300">
                  {echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`)}
                </AlertDescription>
              </Alert>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={enCours}>
                {tCommon("cancel")}
              </Button>
              <Button
                type="button"
                variant={destructive ? "destructive" : "default"}
                onClick={() => void confirmer()}
                disabled={enCours}
              >
                {t(`${type}.confirm`)}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
