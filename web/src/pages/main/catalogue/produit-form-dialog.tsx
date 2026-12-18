import { OptionSelect } from "@/components/shared/option-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { enregistrerProduit, type Categorie, type Echec, type Produit } from "@/lib/catalogue";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  AUCUN,
  createProduitSchema,
  lireNombre,
  sansEspaces,
  UNITES,
  type ProduitFormValues,
} from "./schema";

interface ProduitFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  produit?: Produit | null;
  categories: Categorie[];
  onSaved: () => void;
}

/** Créer ou modifier un produit du catalogue. */
export function ProduitFormDialog({ open, onOpenChange, produit = null, ...rest }: ProduitFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        <ProduitForm key={produit?.id ?? "nouveau"} produit={produit} onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  );
}

function ProduitForm({
  produit,
  categories,
  onSaved,
  onClose,
}: Omit<ProduitFormDialogProps, "open" | "onOpenChange"> & { produit: Produit | null; onClose: () => void }) {
  const t = useTranslations("catalogue.form");
  const tRoot = useTranslations("catalogue");
  const tValidation = useTranslations("catalogue.validation");
  const tCommon = useTranslations("common");
  const [echec, setEchec] = useState<Echec | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ProduitFormValues>({
    resolver: zodResolver(createProduitSchema(tValidation)),
    defaultValues: {
      code: produit?.code ?? "",
      nom: produit?.nom ?? "",
      nomHa: produit?.traductions.ha ?? "",
      nomDje: produit?.traductions.dje ?? "",
      categorieId: produit?.categorie_id ?? AUCUN,
      unite: produit?.unite ?? "sac",
      conditionnement: produit?.conditionnement ?? "",
      prixBase: produit ? String(produit.prix_base) : "",
      seuilStockBas: String(produit?.seuil_stock_bas ?? 0),
      suiviParLot: produit?.suivi_par_lot ?? true,
      actif: produit?.actif ?? true,
    },
    mode: "onTouched",
  });

  const onSubmit = handleSubmit(async (values) => {
    setEchec(null);
    const traductions = {
      ...(values.nomHa ? { ha: values.nomHa } : {}),
      ...(values.nomDje ? { dje: values.nomDje } : {}),
    };
    const result = await enregistrerProduit(
      {
        code: values.code,
        nom: values.nom,
        traductions,
        categorieId: values.categorieId === AUCUN ? null : values.categorieId,
        unite: values.unite,
        conditionnement: values.conditionnement,
        prixBase: Number(sansEspaces(values.prixBase)),
        seuilStockBas: lireNombre(values.seuilStockBas),
        suiviParLot: values.suiviParLot,
        actif: values.actif,
      },
      produit?.id,
    );
    if (result) {
      setEchec(result);
      return;
    }
    onSaved();
    onClose();
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{produit ? t("editTitle") : t("createTitle")}</DialogTitle>
        <DialogDescription>{t("hint")}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={Boolean(errors.code)}>
          <FieldLabel className="mb-1.5 block">{t("code")}</FieldLabel>
          <Input {...register("code")} autoComplete="off" placeholder="NPK-50" className="uppercase" />
          <FieldError errors={[errors.code]} />
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("categorie")}</FieldLabel>
          <Controller
            control={control}
            name="categorieId"
            render={({ field }) => (
              <OptionSelect
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: AUCUN, label: t("sansCategorie") },
                  ...categories.map((c) => ({ value: c.id, label: c.nom })),
                ]}
              />
            )}
          />
        </Field>

        <Field className="sm:col-span-2" data-invalid={Boolean(errors.nom)}>
          <FieldLabel className="mb-1.5 block">{t("nom")}</FieldLabel>
          <Input {...register("nom")} autoComplete="off" placeholder={t("nomPlaceholder")} />
          <FieldError errors={[errors.nom]} />
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("nomHa")}</FieldLabel>
          <Input {...register("nomHa")} autoComplete="off" />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("nomDje")}</FieldLabel>
          <Input {...register("nomDje")} autoComplete="off" />
        </Field>
        <FieldDescription className="-mt-3 sm:col-span-2">{t("traductionsHint")}</FieldDescription>

        <Field data-invalid={Boolean(errors.unite)}>
          <FieldLabel className="mb-1.5 block">{t("unite")}</FieldLabel>
          <Input {...register("unite")} autoComplete="off" list="unites-produit" />
          <datalist id="unites-produit">
            {UNITES.map((unite) => (
              <option key={unite} value={unite} />
            ))}
          </datalist>
          <FieldError errors={[errors.unite]} />
        </Field>

        <Field>
          <FieldLabel className="mb-1.5 block">{t("conditionnement")}</FieldLabel>
          <Input {...register("conditionnement")} autoComplete="off" placeholder="50 kg" />
        </Field>

        <Field data-invalid={Boolean(errors.prixBase)}>
          <FieldLabel className="mb-1.5 block">{t("prixBase")}</FieldLabel>
          <Input {...register("prixBase")} inputMode="numeric" autoComplete="off" />
          <FieldDescription>{t("prixBaseHint")}</FieldDescription>
          <FieldError errors={[errors.prixBase]} />
        </Field>

        <Field data-invalid={Boolean(errors.seuilStockBas)}>
          <FieldLabel className="mb-1.5 block">{t("seuil")}</FieldLabel>
          <Input {...register("seuilStockBas")} inputMode="decimal" autoComplete="off" />
          <FieldDescription>{t("seuilHint")}</FieldDescription>
          <FieldError errors={[errors.seuilStockBas]} />
        </Field>

        {(["suiviParLot", "actif"] as const).map((nom) => (
          <Controller
            key={nom}
            control={control}
            name={nom}
            render={({ field }) => (
              <label className="flex cursor-pointer items-start gap-3 text-sm text-gray-700 dark:text-gray-300">
                <Checkbox
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(checked)}
                  aria-label={t(nom)}
                  className="mt-0.5"
                />
                <span>
                  <span className="block font-medium text-gray-800 dark:text-white/90">{t(nom)}</span>
                  <span className="text-gray-500 dark:text-gray-400">{t(`${nom}Hint`)}</span>
                </span>
              </label>
            )}
          />
        ))}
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
          {produit ? tCommon("saveChanges") : t("create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
