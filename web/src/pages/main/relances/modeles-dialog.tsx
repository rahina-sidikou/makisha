import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { enregistrerReglagesRelances, type Langue, type ReglagesRelances } from "@/lib/paiements";
import { useState, type ChangeEvent } from "react";

const LANGUES: readonly Langue[] = ["fr", "ha", "dje"];
const VARIABLES = ["revendeur", "numero", "montant", "echeance", "jours", "entreprise"].map((v) => `{${v}}`).join(" ");

interface ModelesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reglages: ReglagesRelances;
  /** Lecture seule pour le superviseur. */
  modifiable: boolean;
  onDone: () => void;
}

/** Rythme des relances automatiques et modèles de message, dans les trois langues (cahier, 3.10). */
export function ModelesDialog({ open, onOpenChange, ...props }: ModelesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {open && <Formulaire {...props} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Formulaire({
  reglages,
  modifiable,
  onDone,
  onClose,
}: Omit<ModelesDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("relances.modeles");
  const tLangues = useTranslations("comptes.langues");
  const tCommon = useTranslations("common");
  const [valeurs, setValeurs] = useState(reglages);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const complet =
    valeurs.joursAvant >= 0 && valeurs.intervalle >= 1 && valeurs.modeles.avant_fr.trim() !== "" && valeurs.modeles.apres_fr.trim() !== "";

  const modele = (cle: keyof ReglagesRelances["modeles"]) => ({
    value: valeurs.modeles[cle],
    readOnly: !modifiable,
    onChange: (event: ChangeEvent<HTMLTextAreaElement>) =>
      setValeurs({ ...valeurs, modeles: { ...valeurs.modeles, [cle]: event.target.value } }),
  });

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const echec = await enregistrerReglagesRelances(valeurs);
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
        <DialogTitle>{t("titre")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel className="mb-1.5 block">{t("joursAvant")}</FieldLabel>
          <Input
            type="number"
            min={0}
            max={30}
            readOnly={!modifiable}
            value={valeurs.joursAvant}
            onChange={(event) => setValeurs({ ...valeurs, joursAvant: Math.max(0, Math.round(Number(event.target.value) || 0)) })}
          />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("intervalle")}</FieldLabel>
          <Input
            type="number"
            min={1}
            max={60}
            readOnly={!modifiable}
            value={valeurs.intervalle}
            onChange={(event) => setValeurs({ ...valeurs, intervalle: Math.max(1, Math.round(Number(event.target.value) || 1)) })}
          />
        </Field>
      </div>

      <Tabs defaultValue="fr" className="gap-4">
        <TabsList variant="line">
          {LANGUES.map((l) => (
            <TabsTrigger key={l} value={l}>
              {tLangues(l)}
            </TabsTrigger>
          ))}
        </TabsList>
        {LANGUES.map((l) => (
          <TabsContent key={l} value={l} className="grid gap-4">
            {l !== "fr" && <p className="text-xs text-gray-500 dark:text-gray-400">{t("repliFrancais")}</p>}
            <Field>
              <FieldLabel className="mb-1.5 block">{t("avant")}</FieldLabel>
              <Textarea rows={4} {...modele(`avant_${l}`)} />
            </Field>
            <Field>
              <FieldLabel className="mb-1.5 block">{t("apres")}</FieldLabel>
              <Textarea rows={4} {...modele(`apres_${l}`)} />
            </Field>
          </TabsContent>
        ))}
      </Tabs>
      <p className="text-xs text-gray-500 dark:text-gray-400">{t("variables", { liste: VARIABLES })}</p>

      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={enCours}>
          {modifiable ? tCommon("cancel") : tCommon("close")}
        </Button>
        {modifiable && (
          <Button type="button" onClick={() => void enregistrer()} disabled={enCours || !complet}>
            {t("enregistrer")}
          </Button>
        )}
      </DialogFooter>
    </div>
  );
}
