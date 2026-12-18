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
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { envoyerPreuve, validerLivraison, type LigneALivrer, type Livraison } from "@/lib/tournees";
import { cn } from "@/utils";
import { formatQuantite } from "@/utils/format";
import { useState } from "react";

const ISSUES = ["livree", "partielle", "echouee"] as const;
type Issue = (typeof ISSUES)[number];

interface ValidationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  livraison: Livraison;
  lignes: LigneALivrer[];
  onDone: () => void;
}

/**
 * Valider une livraison depuis le bureau (par exemple le bon signé rapporté
 * par le chauffeur) : la photo de la preuve est obligatoire, sauf en cas d'échec.
 */
export function ValidationDialog({ open, onOpenChange, ...props }: ValidationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && <Formulaire {...props} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

const lireQuantite = (valeur: string) => {
  const nombre = Number(valeur.replace(",", "."));
  return valeur.trim() === "" || !Number.isFinite(nombre) || nombre < 0 ? null : nombre;
};

function Formulaire({
  livraison,
  lignes,
  onDone,
  onClose,
}: Omit<ValidationDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("tournees.validation");
  const tRoot = useTranslations("tournees");
  const tCommon = useTranslations("common");
  const [issue, setIssue] = useState<Issue>("livree");
  const [receptionnaire, setReceptionnaire] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [remis, setRemis] = useState<Record<string, string>>({});
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const aLivrer = lignes.filter((l) => l.reste_a_livrer > 0);
  const quantites = aLivrer.map((l) => ({ ligne: l, quantite: lireQuantite(remis[l.id] ?? "") }));
  const partielleValide =
    quantites.every((q) => q.quantite === null || q.quantite <= q.ligne.reste_a_livrer) &&
    quantites.some((q) => (q.quantite ?? 0) > 0);
  const complet =
    issue === "echouee"
      ? motif.trim() !== ""
      : photo !== null && (issue === "livree" || partielleValide);

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    let chemin: string | undefined;
    if (issue !== "echouee" && photo) {
      const envoye = await envoyerPreuve(livraison.id, photo);
      if (!envoye) {
        setEnCours(false);
        setErreur(t("photoEchec"));
        return;
      }
      chemin = envoye;
    }
    const echec = await validerLivraison(livraison.id, issue, {
      receptionnaire,
      photo: chemin,
      motif,
      lignes:
        issue === "partielle"
          ? quantites.flatMap((q) => (q.quantite ? [{ commandeLigneId: q.ligne.id, quantite: q.quantite }] : []))
          : undefined,
    });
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
        <DialogTitle>{t("titre", { numero: livraison.commande_numero })}</DialogTitle>
        <DialogDescription>{t("description", { revendeur: livraison.revendeur_nom })}</DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={t("issue")}>
        {ISSUES.map((cle) => (
          <button
            key={cle}
            type="button"
            role="radio"
            aria-checked={issue === cle}
            onClick={() => setIssue(cle)}
            className={cn(
              "rounded-xl border px-3 py-2.5 text-start text-sm transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none",
              issue === cle
                ? "border-brand-500 bg-brand-50 font-medium text-gray-800 ring-1 ring-brand-500 dark:border-brand-400 dark:bg-brand-500/10 dark:text-white/90"
                : "border-gray-200 text-gray-700 hover:border-gray-300 dark:border-gray-800 dark:text-gray-300",
            )}
          >
            {t(`issues.${cle}`)}
          </button>
        ))}
      </div>

      {issue === "echouee" ? (
        <Field>
          <FieldLabel className="mb-1.5 block">{t("motif")}</FieldLabel>
          <Textarea value={motif} onChange={(event) => setMotif(event.target.value)} rows={3} placeholder={t("motifExemple")} />
        </Field>
      ) : (
        <>
          {issue === "partielle" && (
            <div className="grid gap-2">
              <p className="text-sm text-gray-500 dark:text-gray-400">{t("partielleAide")}</p>
              {aLivrer.map((l) => (
                <div key={l.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0 text-sm">
                    <p className="truncate text-gray-800 dark:text-white/90">{l.produit_nom}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {t("reste", { quantite: formatQuantite(l.reste_a_livrer, l.unite) })}
                    </p>
                  </div>
                  <Input
                    inputMode="decimal"
                    className="w-24"
                    aria-label={t("remisDe", { produit: l.produit_nom })}
                    value={remis[l.id] ?? ""}
                    onChange={(event) => setRemis({ ...remis, [l.id]: event.target.value })}
                  />
                </div>
              ))}
            </div>
          )}
          <Field>
            <FieldLabel className="mb-1.5 block">{t("receptionnaire")}</FieldLabel>
            <Input value={receptionnaire} onChange={(event) => setReceptionnaire(event.target.value)} />
          </Field>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("photo")}</FieldLabel>
            <Input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
            />
            <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{t("photoAide")}</p>
          </Field>
        </>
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
        <Button type="button" variant={issue === "echouee" ? "destructive" : "default"} onClick={() => void enregistrer()} disabled={enCours || !complet}>
          {t(`enregistrer.${issue}`)}
        </Button>
      </DialogFooter>
    </div>
  );
}
