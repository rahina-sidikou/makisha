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
import { Field, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { annulerCommande, type Commande } from "@/lib/commandes";
import { useState } from "react";

interface AnnulationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commande: Commande;
  onDone: () => void;
}

/** Annuler une commande : le motif est obligatoire et reste sur la fiche. */
export function AnnulationDialog({ open, onOpenChange, commande, onDone }: AnnulationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && <Annulation commande={commande} onDone={onDone} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Annulation({ commande, onDone, onClose }: { commande: Commande; onDone: () => void; onClose: () => void }) {
  const t = useTranslations("commandes.annulation");
  const tRoot = useTranslations("commandes");
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const annuler = async () => {
    setEnCours(true);
    const echec = await annulerCommande(commande.id, motif.trim());
    setEnCours(false);
    if (echec) {
      setErreur(echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`));
      return;
    }
    onDone();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("title", { numero: commande.numero })}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel className="mb-1.5 block">{t("motif")}</FieldLabel>
        <Textarea value={motif} onChange={(event) => setMotif(event.target.value)} rows={3} placeholder={t("motifPlaceholder")} />
      </Field>
      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={enCours}>
          {t("garder")}
        </Button>
        <Button type="button" variant="destructive" onClick={() => void annuler()} disabled={enCours || motif.trim().length < 3}>
          {t("confirmer")}
        </Button>
      </DialogFooter>
    </div>
  );
}
