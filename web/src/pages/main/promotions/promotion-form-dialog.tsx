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
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import {
  enregistrerPromotion,
  TYPES_PROMOTION,
  type Categorie,
  type Echec,
  type Promotion,
} from "@/lib/catalogue";
import type { Zone } from "@/lib/comptes";
import { NIVEAUX, type NiveauRevendeur } from "@/lib/revendeurs";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { AUCUN, createPromotionSchema, sansEspaces, TOUS, type PromotionFormValues } from "./schema";

interface PromotionFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  promotion: Promotion | null;
  produits: { id: string; nom: string; unite: string }[];
  categories: Categorie[];
  zones: Zone[];
  aujourdhui: string;
  onSaved: () => void;
}

/** Créer ou modifier une promotion. */
export function PromotionFormDialog({ open, onOpenChange, ...rest }: PromotionFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {open && <PromotionForm key={rest.promotion?.id ?? "nouvelle"} onClose={() => onOpenChange(false)} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

function PromotionForm({
  promotion,
  produits,
  categories,
  zones,
  aujourdhui,
  onSaved,
  onClose,
}: Omit<PromotionFormDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("promotions.form");
  const tRoot = useTranslations("promotions");
  const tValidation = useTranslations("promotions.validation");
  const tNiveaux = useTranslations("revendeurs.form.niveaux");
  const tCommon = useTranslations("common");
  const [echec, setEchec] = useState<Echec | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PromotionFormValues>({
    resolver: zodResolver(createPromotionSchema(tValidation)),
    defaultValues: {
      nom: promotion?.nom ?? "",
      description: promotion?.description ?? "",
      type: promotion?.type ?? "remise_pourcentage",
      valeur: promotion && promotion.type !== "gratuite" ? String(promotion.valeur) : "",
      achetes: promotion?.type === "gratuite" ? String(promotion.quantite_min) : "10",
      offerts: promotion?.type === "gratuite" ? String(promotion.quantite_offerte) : "1",
      cible: promotion?.categorie_id ? "categorie" : "produit",
      produitId: promotion?.produit_id ?? AUCUN,
      categorieId: promotion?.categorie_id ?? AUCUN,
      quantiteMin: promotion && promotion.type !== "gratuite" ? String(promotion.quantite_min) : "1",
      niveau: promotion?.niveau ?? TOUS,
      regionId: promotion?.zone_id ?? TOUS,
      dateDebut: promotion?.date_debut ?? aujourdhui,
      dateFin: promotion?.date_fin ?? "",
    },
    mode: "onTouched",
  });

  const type = useWatch({ control, name: "type" });
  const cible = useWatch({ control, name: "cible" });
  const produitId = useWatch({ control, name: "produitId" });
  const unite = produits.find((p) => p.id === produitId)?.unite ?? t("unite");
  const nombre = (texte: string) => Number(sansEspaces(texte));

  const onSubmit = handleSubmit(async (v) => {
    setEchec(null);
    const gratuite = v.type === "gratuite";
    const result = await enregistrerPromotion(
      {
        nom: v.nom,
        description: v.description,
        type: v.type,
        valeur: gratuite ? 0 : nombre(v.valeur),
        produitId: v.cible === "produit" ? v.produitId : null,
        categorieId: v.cible === "categorie" ? v.categorieId : null,
        niveau: v.niveau === TOUS ? null : (v.niveau as NiveauRevendeur),
        zoneId: v.regionId === TOUS ? null : v.regionId,
        quantiteMin: gratuite ? nombre(v.achetes) : nombre(v.quantiteMin),
        quantiteOfferte: gratuite ? nombre(v.offerts) : 0,
        dateDebut: v.dateDebut,
        dateFin: v.dateFin,
      },
      promotion?.id,
    );
    if (result) {
      setEchec(result);
      return;
    }
    onSaved();
    onClose();
  });

  const select = (nom: "type" | "cible" | "produitId" | "categorieId" | "niveau" | "regionId", options: { value: string; label: string }[]) => (
    <Controller
      control={control}
      name={nom}
      render={({ field }) => <OptionSelect value={field.value} onChange={field.onChange} options={options} />}
    />
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{promotion ? t("editTitle") : t("createTitle")}</DialogTitle>
        <DialogDescription>{t("hint")}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field className="sm:col-span-2" data-invalid={Boolean(errors.nom)}>
          <FieldLabel className="mb-1.5 block">{t("nom")}</FieldLabel>
          <Input {...register("nom")} autoComplete="off" placeholder={t("nomPlaceholder")} />
          <FieldError errors={[errors.nom]} />
        </Field>

        <Field className="sm:col-span-2">
          <FieldLabel className="mb-1.5 block">{t("type")}</FieldLabel>
          {select("type", TYPES_PROMOTION.map((value) => ({ value, label: t(`types.${value}`) })))}
        </Field>

        {type === "gratuite" ? (
          <>
            <Field data-invalid={Boolean(errors.achetes)}>
              <FieldLabel className="mb-1.5 block">{t("achetes", { unite })}</FieldLabel>
              <Input {...register("achetes")} inputMode="numeric" autoComplete="off" />
              <FieldError errors={[errors.achetes]} />
            </Field>
            <Field data-invalid={Boolean(errors.offerts)}>
              <FieldLabel className="mb-1.5 block">{t("offerts", { unite })}</FieldLabel>
              <Input {...register("offerts")} inputMode="numeric" autoComplete="off" />
              <FieldError errors={[errors.offerts]} />
            </Field>
          </>
        ) : (
          <>
            <Field data-invalid={Boolean(errors.valeur)}>
              <FieldLabel className="mb-1.5 block">{t(`valeur.${type}`, { unite })}</FieldLabel>
              <Input {...register("valeur")} inputMode="numeric" autoComplete="off" />
              <FieldError errors={[errors.valeur]} />
            </Field>
            <Field data-invalid={Boolean(errors.quantiteMin)}>
              <FieldLabel className="mb-1.5 block">{t("quantiteMin", { unite })}</FieldLabel>
              <Input {...register("quantiteMin")} inputMode="numeric" autoComplete="off" />
              <FieldError errors={[errors.quantiteMin]} />
            </Field>
          </>
        )}

        <Field>
          <FieldLabel className="mb-1.5 block">{t("cible")}</FieldLabel>
          {select("cible", [
            { value: "produit", label: t("cibles.produit") },
            { value: "categorie", label: t("cibles.categorie") },
          ])}
        </Field>
        {cible === "produit" ? (
          <Field data-invalid={Boolean(errors.produitId)}>
            <FieldLabel className="mb-1.5 block">{t("produit")}</FieldLabel>
            {select("produitId", [
              { value: AUCUN, label: t("choisirProduit") },
              ...produits.map((p) => ({ value: p.id, label: p.nom })),
            ])}
            <FieldError errors={[errors.produitId]} />
          </Field>
        ) : (
          <Field data-invalid={Boolean(errors.categorieId)}>
            <FieldLabel className="mb-1.5 block">{t("categorie")}</FieldLabel>
            {select("categorieId", [
              { value: AUCUN, label: t("choisirCategorie") },
              ...categories.map((c) => ({ value: c.id, label: c.nom })),
            ])}
            <FieldError errors={[errors.categorieId]} />
          </Field>
        )}

        <Field>
          <FieldLabel className="mb-1.5 block">{t("niveau")}</FieldLabel>
          {select("niveau", [
            { value: TOUS, label: t("tousNiveaux") },
            ...NIVEAUX.map((niveau) => ({ value: niveau, label: tNiveaux(niveau) })),
          ])}
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("region")}</FieldLabel>
          {select("regionId", [
            { value: TOUS, label: t("toutesRegions") },
            ...zones.filter((z) => z.niveau === "region").map((z) => ({ value: z.id, label: z.nom })),
          ])}
        </Field>

        <Field data-invalid={Boolean(errors.dateDebut)}>
          <FieldLabel className="mb-1.5 block">{t("debut")}</FieldLabel>
          <Input {...register("dateDebut")} type="date" />
          <FieldError errors={[errors.dateDebut]} />
        </Field>
        <Field data-invalid={Boolean(errors.dateFin)}>
          <FieldLabel className="mb-1.5 block">{t("fin")}</FieldLabel>
          <Input {...register("dateFin")} type="date" />
          <FieldError errors={[errors.dateFin]} />
        </Field>

        <Field className="sm:col-span-2">
          <FieldLabel className="mb-1.5 block">{t("description")}</FieldLabel>
          <Input {...register("description")} autoComplete="off" />
          <FieldDescription>{t("descriptionHint")}</FieldDescription>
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
          {promotion ? tCommon("saveChanges") : t("create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
