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
import { enregistrerPalier, type Echec, type Palier, type Produit } from "@/lib/catalogue";
import { NIVEAUX, type NiveauRevendeur } from "@/lib/revendeurs";
import { formatMontant } from "@/utils/format";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { createPalierSchema, lireNombre, sansEspaces, TOUS, type PalierFormValues } from "./schema";

interface PalierDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  produit: Produit;
  /** Palier à modifier ; absent pour un nouveau. */
  palier: Palier | null;
  /** Date du jour (AAAA-MM-JJ), proposée comme début. */
  aujourdhui: string;
  onSaved: () => void;
}

/** Un prix selon la quantité achetée et/ou le niveau du revendeur. */
export function PalierDialog({ open, onOpenChange, ...rest }: PalierDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {open && <PalierForm key={rest.palier?.id ?? "nouveau"} onClose={() => onOpenChange(false)} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

function PalierForm({
  produit,
  palier,
  aujourdhui,
  onSaved,
  onClose,
}: Omit<PalierDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("catalogue.palier");
  const tRoot = useTranslations("catalogue");
  const tNiveaux = useTranslations("revendeurs.form.niveaux");
  const tValidation = useTranslations("catalogue.validation");
  const tCommon = useTranslations("common");
  const [echec, setEchec] = useState<Echec | null>(null);

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<PalierFormValues>({
    resolver: zodResolver(createPalierSchema(tValidation)),
    defaultValues: {
      niveau: palier?.niveau ?? TOUS,
      quantiteMin: String(palier?.quantite_min ?? 1),
      prixUnitaire: palier ? String(palier.prix_unitaire) : "",
      dateDebut: palier?.date_debut ?? aujourdhui,
      dateFin: palier?.date_fin ?? "",
    },
    mode: "onTouched",
  });

  const onSubmit = handleSubmit(async (values) => {
    setEchec(null);
    const result = await enregistrerPalier(
      produit.id,
      {
        niveau: values.niveau === TOUS ? null : (values.niveau as NiveauRevendeur),
        quantiteMin: lireNombre(values.quantiteMin),
        prixUnitaire: Number(sansEspaces(values.prixUnitaire)),
        dateDebut: values.dateDebut,
        dateFin: values.dateFin || null,
      },
      palier?.id,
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
        <DialogTitle>{palier ? t("editTitle") : t("createTitle")}</DialogTitle>
        <DialogDescription>{t("description", { prix: formatMontant(produit.prix_base), unite: produit.unite })}</DialogDescription>
      </DialogHeader>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field data-invalid={Boolean(errors.quantiteMin)}>
          <FieldLabel className="mb-1.5 block">{t("quantiteMin", { unite: produit.unite })}</FieldLabel>
          <Input {...register("quantiteMin")} inputMode="decimal" autoComplete="off" />
          <FieldError errors={[errors.quantiteMin]} />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("niveau")}</FieldLabel>
          <Controller
            control={control}
            name="niveau"
            render={({ field }) => (
              <OptionSelect
                value={field.value}
                onChange={field.onChange}
                options={[
                  { value: TOUS, label: t("tousNiveaux") },
                  ...NIVEAUX.map((niveau) => ({ value: niveau, label: tNiveaux(niveau) })),
                ]}
              />
            )}
          />
        </Field>
        <Field className="sm:col-span-2" data-invalid={Boolean(errors.prixUnitaire)}>
          <FieldLabel className="mb-1.5 block">{t("prix", { unite: produit.unite })}</FieldLabel>
          <Input {...register("prixUnitaire")} inputMode="numeric" autoComplete="off" />
          <FieldError errors={[errors.prixUnitaire]} />
        </Field>
        <Field data-invalid={Boolean(errors.dateDebut)}>
          <FieldLabel className="mb-1.5 block">{t("debut")}</FieldLabel>
          <Input {...register("dateDebut")} type="date" />
          <FieldError errors={[errors.dateDebut]} />
        </Field>
        <Field data-invalid={Boolean(errors.dateFin)}>
          <FieldLabel className="mb-1.5 block">{t("fin")}</FieldLabel>
          <Input {...register("dateFin")} type="date" />
          <FieldDescription>{t("finHint")}</FieldDescription>
          <FieldError errors={[errors.dateFin]} />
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
          {palier ? tCommon("saveChanges") : t("create")}
        </Button>
      </DialogFooter>
    </form>
  );
}
