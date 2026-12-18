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
import { useState } from "react";

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Renvoie un message d'erreur à afficher, ou null si tout s'est bien passé. */
  onConfirm: () => Promise<string | null>;
}

/** Demander confirmation avant une action (arrêter, mettre à la corbeille…). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  destructive = false,
  onConfirm,
}: ConfirmDialogProps) {
  const tCommon = useTranslations("common");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const confirmer = async () => {
    setEnCours(true);
    setErreur(null);
    const message = await onConfirm();
    setEnCours(false);
    if (message) {
      setErreur(message);
      return;
    }
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(suivant) => {
        if (!suivant) setErreur(null);
        onOpenChange(suivant);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {erreur && (
          <Alert variant="destructive">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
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
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
