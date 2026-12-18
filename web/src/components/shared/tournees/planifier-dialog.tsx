import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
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
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { chargerPlanification, planifierLivraison } from "@/lib/tournees";
import { formatJour } from "@/utils/format";
import { useState } from "react";

const HORS_TOURNEE = "hors";

export interface CommandeAPlanifier {
  id: string;
  numero: string;
  revendeur_nom: string;
}

interface PlanifierDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commande: CommandeAPlanifier | null;
  /** Livraison échouée ou partielle que celle-ci reprend. */
  remplaceId?: string | null;
  initial?: { date: string | null; livreurId: string | null; tourneeId: string | null };
  onDone: () => void;
}

/** Planifier (ou replanifier) la livraison d'une commande : livreur, date, tournée (cahier, 4.10). */
export function PlanifierDialog({ open, onOpenChange, commande, ...props }: PlanifierDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && commande && <Formulaire commande={commande} {...props} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulaire({
  commande,
  remplaceId = null,
  initial,
  onDone,
  onClose,
}: Omit<PlanifierDialogProps, "open" | "onOpenChange" | "commande"> & { commande: CommandeAPlanifier; onClose: () => void }) {
  const t = useTranslations("tournees.planifier");
  const tRoot = useTranslations("tournees");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerPlanification, null);
  const [tourneeId, setTourneeId] = useState(initial?.tourneeId ?? HORS_TOURNEE);
  const [date, setDate] = useState(initial?.date ?? aujourdhuiNiamey());
  const [livreurId, setLivreurId] = useState(initial?.livreurId ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  if (loading) return <Skeleton className="h-64 rounded-xl bg-gray-200 dark:bg-gray-800" />;
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  const tournee = data.tournees.find((x) => x.id === tourneeId) ?? null;
  const complet = tournee !== null || (date !== "" && livreurId !== "");

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const echec = await planifierLivraison(
      commande.id,
      tournee?.jour ?? date,
      tournee?.agent_id ?? livreurId,
      tournee?.id ?? null,
      remplaceId,
    );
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
        <DialogTitle>{t(remplaceId ? "titreReprise" : "titre", { numero: commande.numero })}</DialogTitle>
        <DialogDescription>{t("description", { revendeur: commande.revendeur_nom })}</DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel className="mb-1.5 block">{t("tournee")}</FieldLabel>
        <OptionSelect
          value={tourneeId}
          onChange={setTourneeId}
          options={[
            { value: HORS_TOURNEE, label: t("horsTournee") },
            ...data.tournees.map((x) => ({
              value: x.id,
              label: [formatJour(x.jour), x.agent_nom, x.nom].filter(Boolean).join(" · "),
            })),
          ]}
        />
        <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{t(tournee ? "tourneeAide" : "horsTourneeAide")}</p>
      </Field>

      {!tournee && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel className="mb-1.5 block">{t("date")}</FieldLabel>
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("livreur")}</FieldLabel>
            <OptionSelect
              value={livreurId || null}
              onChange={setLivreurId}
              placeholder={t("choisir")}
              options={data.commerciaux
                .filter((c) => c.actif || c.id === livreurId)
                .map((c) => ({ value: c.id, label: c.nom_complet }))}
            />
          </Field>
        </div>
      )}

      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={enCours}>
          {tCommon("cancel")}
        </Button>
        <Button type="button" onClick={() => void enregistrer()} disabled={enCours || !complet}>
          {t("enregistrer")}
        </Button>
      </DialogFooter>
    </div>
  );
}
