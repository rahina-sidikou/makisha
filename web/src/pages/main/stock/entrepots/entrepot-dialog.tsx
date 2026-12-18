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
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import type { Responsable, Zone } from "@/lib/comptes";
import { enregistrerEntrepot, type Entrepot } from "@/lib/stock";
import { useState } from "react";

const AUCUN = "aucun";

interface EntrepotDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null : nouvel entrepôt. */
  entrepot: Entrepot | null;
  zones: Zone[];
  responsables: Responsable[];
  onDone: () => void;
}

export function EntrepotDialog({ open, onOpenChange, ...props }: EntrepotDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && <Formulaire {...props} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

const lireCoordonnee = (valeur: string) => {
  const nombre = Number(valeur.replace(",", "."));
  return valeur.trim() === "" || !Number.isFinite(nombre) ? null : nombre;
};

function Formulaire({
  entrepot,
  zones,
  responsables,
  onDone,
  onClose,
}: Omit<EntrepotDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("stock.entrepots.formulaire");
  const tStock = useTranslations("stock");
  const tCommon = useTranslations("common");
  const [nom, setNom] = useState(entrepot?.nom ?? "");
  const [zoneId, setZoneId] = useState(entrepot?.zone_id ?? AUCUN);
  const [adresse, setAdresse] = useState(entrepot?.adresse ?? "");
  const [responsableId, setResponsableId] = useState(entrepot?.responsable_id ?? AUCUN);
  const [latitude, setLatitude] = useState(entrepot?.latitude?.toString() ?? "");
  const [longitude, setLongitude] = useState(entrepot?.longitude?.toString() ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const echec = await enregistrerEntrepot(entrepot?.id ?? null, {
      nom,
      zoneId: zoneId === AUCUN ? null : zoneId,
      adresse,
      responsableId: responsableId === AUCUN ? null : responsableId,
      latitude: lireCoordonnee(latitude),
      longitude: lireCoordonnee(longitude),
    });
    setEnCours(false);
    if (echec) {
      setErreur(echec.cle === "regle" ? echec.message : tStock(`echecs.${echec.cle}`));
      return;
    }
    onDone();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{entrepot ? t("titreModifier", { nom: entrepot.nom }) : t("titreNouveau")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field className="sm:col-span-2">
          <FieldLabel className="mb-1.5 block">{t("nom")}</FieldLabel>
          <Input value={nom} onChange={(event) => setNom(event.target.value)} placeholder={t("nomExemple")} />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("zone")}</FieldLabel>
          <OptionSelect
            value={zoneId}
            onChange={setZoneId}
            options={[
              { value: AUCUN, label: t("aucuneZone") },
              ...zones
                .filter((z) => z.niveau === "region" || z.niveau === "departement")
                .map((z) => ({ value: z.id, label: z.niveau === "region" ? t("region", { nom: z.nom }) : z.nom })),
            ]}
          />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("responsable")}</FieldLabel>
          <OptionSelect
            value={responsableId}
            onChange={setResponsableId}
            options={[
              { value: AUCUN, label: t("aucunResponsable") },
              ...responsables.filter((r) => r.actif || r.id === responsableId).map((r) => ({ value: r.id, label: r.nom_complet })),
            ]}
          />
        </Field>
        <Field className="sm:col-span-2">
          <FieldLabel className="mb-1.5 block">{t("adresse")}</FieldLabel>
          <Input value={adresse} onChange={(event) => setAdresse(event.target.value)} />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("latitude")}</FieldLabel>
          <Input inputMode="decimal" value={latitude} onChange={(event) => setLatitude(event.target.value)} placeholder="13.5128" />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("longitude")}</FieldLabel>
          <Input inputMode="decimal" value={longitude} onChange={(event) => setLongitude(event.target.value)} placeholder="2.1126" />
        </Field>
        <p className="text-xs text-gray-500 sm:col-span-2 dark:text-gray-400">{t("positionAide")}</p>
      </div>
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
        <Button type="button" onClick={() => void enregistrer()} disabled={enCours || nom.trim().length < 2}>
          {tCommon("saveChanges")}
        </Button>
      </DialogFooter>
    </div>
  );
}
