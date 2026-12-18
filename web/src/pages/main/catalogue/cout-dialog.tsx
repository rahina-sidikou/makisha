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
import { enregistrerCout, type Echec, type Produit } from "@/lib/catalogue";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { createCoutSchema, sansEspaces, type CoutFormValues } from "./schema";

interface CoutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  produit: Produit;
  aujourdhui: string;
  onSaved: () => void;
}

/** Nouveau coût de revient (administrateur) : l'ancien reste pour les marges passées. */
export function CoutDialog({ open, onOpenChange, ...rest }: CoutDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && <CoutForm onClose={() => onOpenChange(false)} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

function CoutForm({
  produit,
  aujourdhui,
  onSaved,
  onClose,
}: Omit<CoutDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("catalogue.cout");
  const tRoot = useTranslations("catalogue");
  const tValidation = useTranslations("catalogue.validation");
  const tCommon = useTranslations("common");
  const [echec, setEchec] = useState<Echec | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<CoutFormValues>({
    resolver: zodResolver(createCoutSchema(tValidation)),
    defaultValues: { cout: "", dateDebut: aujourdhui },
    mode: "onTouched",
  });

  const onSubmit = handleSubmit(async (values) => {
    setEchec(null);
    const result = await enregistrerCout(produit.id, Number(sansEspaces(values.cout)), values.dateDebut);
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
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description", { nom: produit.nom })}</DialogDescription>
      </DialogHeader>
      <Field data-invalid={Boolean(errors.cout)}>
        <FieldLabel className="mb-1.5 block">{t("montant", { unite: produit.unite })}</FieldLabel>
        <Input {...register("cout")} inputMode="numeric" autoComplete="off" />
        <FieldError errors={[errors.cout]} />
      </Field>
      <Field data-invalid={Boolean(errors.dateDebut)}>
        <FieldLabel className="mb-1.5 block">{t("dateEffet")}</FieldLabel>
        <Input {...register("dateDebut")} type="date" />
        <FieldDescription>{t("dateEffetHint")}</FieldDescription>
        <FieldError errors={[errors.dateDebut]} />
      </Field>
      {echec && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {echec.cle === "existe" ? t("dejaCeJour") : echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`)}
          </AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {t("enregistrer")}
        </Button>
      </DialogFooter>
    </form>
  );
}
