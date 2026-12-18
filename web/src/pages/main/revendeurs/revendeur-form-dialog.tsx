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
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useTranslations } from "@/i18n";
import { InfoCircleIcon, OctagonAlertIcon } from "@/icons";
import { LANGUES, type Zone } from "@/lib/comptes";
import {
  chercherDoublons,
  enregistrerRevendeur,
  NIVEAUX,
  STATUTS,
  TYPES_PDV,
  type CommercialChoix,
  type Doublon,
  type Echec,
  type Revendeur,
} from "@/lib/revendeurs";
import { formatNombre } from "@/utils/format";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import {
  AUCUN,
  createRevendeurSchema,
  sansEspaces,
  TELEPHONE,
  type RevendeurFormValues,
} from "./schema";

interface RevendeurFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Revendeur à modifier ; absent pour une création. */
  revendeur?: Revendeur | null;
  zones: Zone[];
  commerciaux: CommercialChoix[];
  onSaved: () => void;
}

/** Créer ou modifier un revendeur. */
export function RevendeurFormDialog({
  open,
  onOpenChange,
  revendeur = null,
  ...rest
}: RevendeurFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <RevendeurForm
          key={revendeur?.id ?? "nouveau"}
          revendeur={revendeur}
          onClose={() => onOpenChange(false)}
          {...rest}
        />
      </DialogContent>
    </Dialog>
  );
}

// 22790123456 → « 90 12 34 56 », comme on le tape.
const telephoneLisible = (telephone: string | null) =>
  telephone ? telephone.slice(-8).replace(/(\d{2})(?=\d)/g, "$1 ") : "";

// Monté avec la fenêtre : le formulaire repart de zéro à chaque ouverture.
function RevendeurForm({
  revendeur,
  zones,
  commerciaux,
  onSaved,
  onClose,
}: Omit<RevendeurFormDialogProps, "open" | "onOpenChange"> & {
  revendeur: Revendeur | null;
  onClose: () => void;
}) {
  const t = useTranslations("revendeurs.form");
  const tRoot = useTranslations("revendeurs");
  const tValidation = useTranslations("revendeurs.validation");
  const tLangues = useTranslations("comptes.langues");
  const tCommon = useTranslations("common");

  const creation = revendeur === null;
  const zoneActuelle = zones.find((zone) => zone.id === revendeur?.zone_id);
  const [echec, setEchec] = useState<Echec | null>(null);
  const [doublons, setDoublons] = useState<Doublon[]>([]);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<RevendeurFormValues>({
    resolver: zodResolver(createRevendeurSchema(tValidation)),
    defaultValues: {
      nom: revendeur?.nom ?? "",
      nomGerant: revendeur?.nom_gerant ?? "",
      telephone: telephoneLisible(revendeur?.telephone ?? null),
      telephone2: telephoneLisible(revendeur?.telephone_2 ?? null),
      typePdv: revendeur?.type_pdv ?? "boutique",
      regionId: zoneActuelle?.regionId ?? AUCUN,
      zoneId: zoneActuelle && zoneActuelle.id !== zoneActuelle.regionId ? zoneActuelle.id : AUCUN,
      adresse: revendeur?.adresse ?? "",
      langue: revendeur?.langue ?? "fr",
      commercialId: revendeur?.commercial_id ?? AUCUN,
      niveau: revendeur?.niveau ?? "nouveau",
      statut: revendeur?.statut ?? "actif",
      plafondCredit: String(revendeur?.plafond_credit ?? 0),
      delaiPaiementJours: String(revendeur?.delai_paiement_jours ?? 0),
      notes: revendeur?.notes ?? "",
    },
    mode: "onTouched",
  });

  const regionId = useWatch({ control, name: "regionId" });
  const plafond = useWatch({ control, name: "plafondCredit" });

  // Numéro déjà connu : on prévient, sans bloquer (même gérant, deux boutiques…).
  const verifierTelephone = async (valeur: string) => {
    const telephone = sansEspaces(valeur);
    setDoublons(TELEPHONE.test(telephone) ? await chercherDoublons(telephone, revendeur?.id) : []);
  };

  const options = (valeurs: readonly string[], cle: string) =>
    valeurs.map((value) => ({ value, label: t(`${cle}.${value}`) }));

  const onSubmit = handleSubmit(async (values) => {
    setEchec(null);
    const result = await enregistrerRevendeur(
      {
        nom: values.nom,
        nomGerant: values.nomGerant,
        telephone: sansEspaces(values.telephone),
        telephone2: sansEspaces(values.telephone2),
        typePdv: values.typePdv,
        zoneId:
          values.regionId === AUCUN ? null : values.zoneId === AUCUN ? values.regionId : values.zoneId,
        adresse: values.adresse,
        langue: values.langue,
        commercialId: values.commercialId === AUCUN ? null : values.commercialId,
        niveau: values.niveau,
        statut: values.statut,
        plafondCredit: Number(sansEspaces(values.plafondCredit)),
        delaiPaiementJours: Number(sansEspaces(values.delaiPaiementJours)),
        notes: values.notes,
      },
      revendeur?.id,
    );
    if (result) {
      setEchec(result);
      return;
    }
    onSaved();
    onClose();
  });

  const champ = (nom: keyof RevendeurFormValues) => ({
    "data-invalid": Boolean(errors[nom]),
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{creation ? t("createTitle") : t("editTitle")}</DialogTitle>
        <DialogDescription>
          {creation ? t("createHint") : t("editHint", { code: revendeur.code })}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field className="sm:col-span-2" {...champ("nom")}>
          <FieldLabel className="mb-1.5 block">{t("nom")}</FieldLabel>
          <Input {...register("nom")} autoComplete="off" placeholder={t("nomPlaceholder")} />
          <FieldError errors={[errors.nom]} />
        </Field>

        <Field {...champ("nomGerant")}>
          <FieldLabel className="mb-1.5 block">{t("gerant")}</FieldLabel>
          <Input {...register("nomGerant")} autoComplete="off" />
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("type")}</FieldLabel>
          <Controller
            control={control}
            name="typePdv"
            render={({ field }) => (
              <OptionSelect value={field.value} onChange={field.onChange} options={options(TYPES_PDV, "types")} />
            )}
          />
        </Field>

        <Field {...champ("telephone")}>
          <FieldLabel className="mb-1.5 block">{t("telephone")}</FieldLabel>
          <Input
            {...register("telephone", { onBlur: (event) => void verifierTelephone(event.target.value) })}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="90 12 34 56"
          />
          <FieldError errors={[errors.telephone]} />
        </Field>

        <Field {...champ("telephone2")}>
          <FieldLabel className="mb-1.5 block">{t("telephone2")}</FieldLabel>
          <Input {...register("telephone2")} type="tel" inputMode="tel" autoComplete="off" />
          <FieldError errors={[errors.telephone2]} />
        </Field>

        {doublons.length > 0 && (
          <Alert variant="warning" className="sm:col-span-2">
            <InfoCircleIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">
              {t("doublon", {
                liste: doublons
                  .map((d) => `${d.nom} (${d.code}${d.commercial_nom ? `, ${d.commercial_nom}` : ""})`)
                  .join(", "),
              })}
            </AlertDescription>
          </Alert>
        )}

        <Field>
          <FieldLabel className="mb-1.5 block">{t("region")}</FieldLabel>
          <Controller
            control={control}
            name="regionId"
            render={({ field }) => (
              <OptionSelect
                value={field.value}
                onChange={(value) => {
                  field.onChange(value);
                  setValue("zoneId", AUCUN);
                }}
                options={[
                  { value: AUCUN, label: t("aucuneRegion") },
                  ...zones
                    .filter((zone) => zone.niveau === "region")
                    .map((zone) => ({ value: zone.id, label: zone.nom })),
                ]}
              />
            )}
          />
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("zone")}</FieldLabel>
          <Controller
            control={control}
            name="zoneId"
            render={({ field }) => (
              <OptionSelect
                value={field.value}
                onChange={field.onChange}
                disabled={regionId === AUCUN}
                options={[
                  { value: AUCUN, label: t("touteLaRegion") },
                  ...zones
                    .filter((zone) => zone.regionId === regionId && zone.id !== regionId)
                    .map((zone) => ({ value: zone.id, label: zone.nom })),
                ]}
              />
            )}
          />
        </Field>

        <Field className="sm:col-span-2">
          <FieldLabel className="mb-1.5 block">{t("adresse")}</FieldLabel>
          <Input {...register("adresse")} autoComplete="off" placeholder={t("adressePlaceholder")} />
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("commercial")}</FieldLabel>
          <Controller
            control={control}
            name="commercialId"
            render={({ field }) => (
              <OptionSelect
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: AUCUN, label: t("aucunCommercial") },
                  ...commerciaux
                    .filter((c) => c.actif || c.id === revendeur?.commercial_id)
                    .map((c) => ({
                      value: c.id,
                      label: c.code_agent ? `${c.nom_complet} · ${c.code_agent}` : c.nom_complet,
                    })),
                ]}
              />
            )}
          />
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("langue")}</FieldLabel>
          <Controller
            control={control}
            name="langue"
            render={({ field }) => (
              <OptionSelect
                value={field.value}
                onChange={field.onChange}
                options={LANGUES.map((value) => ({ value, label: tLangues(value) }))}
              />
            )}
          />
          <FieldDescription>{t("langueHint")}</FieldDescription>
        </Field>

        <p className="border-t border-gray-200 pt-4 text-sm font-medium text-gray-800 sm:col-span-2 dark:border-gray-800 dark:text-white/90">
          {t("siege")}
        </p>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("niveau")}</FieldLabel>
          <Controller
            control={control}
            name="niveau"
            render={({ field }) => (
              <OptionSelect value={field.value} onChange={field.onChange} options={options(NIVEAUX, "niveaux")} />
            )}
          />
          <FieldDescription>{t("niveauHint")}</FieldDescription>
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("statut")}</FieldLabel>
          <Controller
            control={control}
            name="statut"
            render={({ field }) => (
              <OptionSelect value={field.value} onChange={field.onChange} options={options(STATUTS, "statuts")} />
            )}
          />
        </Field>

        <Field {...champ("plafondCredit")}>
          <FieldLabel className="mb-1.5 block">{t("plafond")}</FieldLabel>
          <Input {...register("plafondCredit")} inputMode="numeric" autoComplete="off" />
          <FieldDescription>
            {/^\d+$/.test(sansEspaces(plafond)) && Number(sansEspaces(plafond)) > 0
              ? t("plafondValeur", { montant: formatNombre(Number(sansEspaces(plafond))) })
              : t("plafondZero")}
          </FieldDescription>
          <FieldError errors={[errors.plafondCredit]} />
        </Field>

        <Field {...champ("delaiPaiementJours")}>
          <FieldLabel className="mb-1.5 block">{t("delai")}</FieldLabel>
          <Input {...register("delaiPaiementJours")} inputMode="numeric" autoComplete="off" />
          <FieldDescription>{t("delaiHint")}</FieldDescription>
          <FieldError errors={[errors.delaiPaiementJours]} />
        </Field>

        <Field className="sm:col-span-2">
          <FieldLabel className="mb-1.5 block">{t("notes")}</FieldLabel>
          <Textarea {...register("notes")} rows={2} />
        </Field>
      </div>

      {echec && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`)}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {creation ? t("create") : tCommon("saveChanges")}
        </Button>
      </DialogFooter>
    </form>
  );
}
