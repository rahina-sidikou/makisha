import { LoadFailure } from "@/components/shared/load-failure";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { CANAUX, messageRelance, ouvrirRelance, programmerRelance, type Canal } from "@/lib/paiements";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { useState } from "react";

export interface CibleRelance {
  revendeurId: string;
  revendeurNom: string;
  telephone: string;
  commandeId: string | null;
  commandeNumero: string | null;
  /** Avant l'échéance : un rappel ; après : une relance. */
  avant: boolean;
}

interface RelanceDialogProps {
  cible: CibleRelance | null;
  onClose: () => void;
  onDone: () => void;
}

// Le message préparé à partir du modèle, dans la langue du revendeur.
const chargerMessage = async (cle: string) => {
  const [commandeId, avant] = cle.split("|");
  return commandeId ? ((await messageRelance(commandeId, avant === "1")) ?? "") : "";
};

/** Relancer un revendeur : WhatsApp, SMS ou appel, tout de suite ou plus tard (cahier, 3.10). */
export function RelanceDialog({ cible, onClose, onDone }: RelanceDialogProps) {
  return (
    <Dialog open={cible !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">{cible && <Chargement cible={cible} onClose={onClose} onDone={onDone} />}</DialogContent>
    </Dialog>
  );
}

function Chargement({ cible, ...props }: { cible: CibleRelance; onClose: () => void; onDone: () => void }) {
  const { data, failed, loading, reload } = useRemoteData(chargerMessage, `${cible.commandeId ?? ""}|${cible.avant ? 1 : 0}`);
  if (loading) return <Skeleton className="h-72 rounded-xl bg-gray-200 dark:bg-gray-800" />;
  if (failed || data === null) return <LoadFailure onRetry={reload} />;
  return <Formulaire cible={cible} messageInitial={data} {...props} />;
}

function Formulaire({
  cible,
  messageInitial,
  onClose,
  onDone,
}: {
  cible: CibleRelance;
  messageInitial: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("relances.dialog");
  const tCanaux = useTranslations("relances.canaux");
  const tCommon = useTranslations("common");
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const [canal, setCanal] = useState<Canal>("whatsapp");
  const [destinataire, setDestinataire] = useState(cible.telephone);
  const [message, setMessage] = useState(messageInitial);
  const [jour, setJour] = useState(aujourdhui);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const plusTard = jour > aujourdhui;
  const complet = destinataire.trim() !== "" && message.trim() !== "";

  const enregistrer = async (envoyee: boolean) => {
    if (envoyee) ouvrirRelance(canal, destinataire, message);
    setEnCours(true);
    setErreur(null);
    const echec = await programmerRelance({
      revendeurId: cible.revendeurId,
      commandeId: cible.commandeId,
      canal,
      destinataire: destinataire.trim(),
      message: message.trim(),
      planifieeLe: plusTard ? `${jour}T08:00:00+01:00` : null,
      envoyee,
    });
    setEnCours(false);
    if (echec) {
      setErreur(echec.cle === "regle" ? echec.message : t("refuse"));
      return;
    }
    onDone();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t(cible.avant ? "titreRappel" : "titre", { revendeur: cible.revendeurNom })}</DialogTitle>
        <DialogDescription>
          {cible.commandeNumero ? t("descriptionCommande", { numero: cible.commandeNumero }) : t("description")}
        </DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t("canal")}>
        {CANAUX.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={canal === c}
            onClick={() => setCanal(c)}
            className={cn(
              "rounded-lg border px-3 py-2 text-sm font-medium transition-colors",
              canal === c
                ? "border-brand-500 bg-brand-50 text-brand-600 dark:border-brand-400 dark:bg-brand-500/10 dark:text-brand-400"
                : "border-gray-200 text-gray-700 hover:border-gray-300 dark:border-gray-800 dark:text-gray-300",
            )}
          >
            {tCanaux(c)}
          </button>
        ))}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel className="mb-1.5 block">{t("destinataire")}</FieldLabel>
          <Input type="tel" value={destinataire} onChange={(event) => setDestinataire(event.target.value)} />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("quand")}</FieldLabel>
          <Input type="date" value={jour} min={aujourdhui} onChange={(event) => setJour(event.target.value)} />
        </Field>
      </div>
      <Field>
        <FieldLabel className="mb-1.5 block">{t(canal === "appel" ? "messageAppel" : "message")}</FieldLabel>
        <Textarea value={message} onChange={(event) => setMessage(event.target.value)} rows={5} />
      </Field>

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
        {plusTard ? (
          <Button type="button" onClick={() => void enregistrer(false)} disabled={enCours || !complet}>
            {t("programmer")}
          </Button>
        ) : (
          <Button type="button" onClick={() => void enregistrer(true)} disabled={enCours || !complet}>
            {t(canal === "appel" ? "appeler" : "envoyer")}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
