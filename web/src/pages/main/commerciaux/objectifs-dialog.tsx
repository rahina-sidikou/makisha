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
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import {
  chargerObjectif,
  enregistrerObjectif,
  type Commercial,
  type Objectif,
} from "@/lib/comptes";
import { formatMois, formatMontant, formatNombre } from "@/utils/format";
import { zodResolver } from "@hookform/resolvers/zod";
import { addMonths, format, parseISO } from "date-fns";
import { useState } from "react";
import { useForm } from "react-hook-form";
import {
  createObjectifsSchema,
  versNombre,
  type ObjectifsFormValues,
} from "./schema";

interface ObjectifsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  commercial: Commercial | null;
  onDone: () => void;
}

/** Fixer les objectifs d'un commercial pour un mois. */
export function ObjectifsDialog({
  open,
  onOpenChange,
  commercial,
  onDone,
}: ObjectifsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {commercial && (
          <Objectifs
            key={commercial.id}
            commercial={commercial}
            onDone={onDone}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

// Du mois dernier (pour corriger) aux quatre mois à venir.
const MOIS_PROPOSES = [-1, 0, 1, 2, 3, 4];

const SEPARATEUR = "|";

// La clé réunit le commercial et le mois : « identifiant|AAAA-MM-01 ».
const chargerObjectifDuMois = (cle: string) => {
  const [commercialId, mois] = cle.split(SEPARATEUR);
  return chargerObjectif(commercialId, mois);
};

interface ObjectifsProps {
  commercial: Commercial;
  onDone: () => void;
  onClose: () => void;
}

// Monté avec la fenêtre : on repart du mois en cours à chaque ouverture.
function Objectifs({ commercial, onDone, onClose }: ObjectifsProps) {
  const t = useTranslations("commerciaux.objectifs");
  const tCommon = useTranslations("common");

  const [mois, setMois] = useState(commercial.mois);
  const { data, failed, loading, reload } = useRemoteData(
    chargerObjectifDuMois,
    `${commercial.id}${SEPARATEUR}${mois}`,
  );

  const moisOptions = MOIS_PROPOSES.map((offset) => {
    const value = format(
      addMonths(parseISO(commercial.mois), offset),
      "yyyy-MM-dd",
    );
    return { value, label: formatMois(value) };
  });

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("title", { name: commercial.nom_complet })}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel className="mb-1.5 block">{t("month")}</FieldLabel>
        <OptionSelect value={mois} onChange={setMois} options={moisOptions} />
      </Field>

      {loading ? (
        <div className="grid gap-5" aria-busy="true">
          {[0, 1, 2].map((index) => (
            <Skeleton
              key={index}
              className="h-16 bg-gray-200 dark:bg-gray-800"
            />
          ))}
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <ObjectifsForm
          key={mois}
          commercial={commercial}
          mois={mois}
          objectif={data}
          onDone={onDone}
          onClose={onClose}
        />
      )}
    </div>
  );
}

interface ObjectifsFormProps extends ObjectifsProps {
  mois: string;
  /** Objectif déjà fixé pour ce mois, s'il y en a un. */
  objectif: Objectif | null;
}

function ObjectifsForm({
  commercial,
  mois,
  objectif,
  onDone,
  onClose,
}: ObjectifsFormProps) {
  const t = useTranslations("commerciaux.objectifs");
  const tComptes = useTranslations("comptes");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const [failed, setFailed] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ObjectifsFormValues>({
    resolver: zodResolver(createObjectifsSchema(t)),
    defaultValues: {
      chiffreAffaires: objectif ? formatNombre(objectif.chiffre_affaires) : "",
      visites: objectif ? formatNombre(objectif.visites) : "",
      nouveauxRevendeurs: objectif
        ? formatNombre(objectif.nouveaux_revendeurs)
        : "",
    },
    mode: "onTouched",
  });

  // Ce qui est déjà fait n'a de sens que pour le mois en cours.
  const moisEnCours = mois === commercial.mois;

  const fields = [
    {
      name: "chiffreAffaires",
      label: t("ca"),
      done: formatMontant(commercial.ca_mois),
    },
    {
      name: "visites",
      label: t("visits"),
      done: formatNombre(commercial.visites_mois),
    },
    {
      name: "nouveauxRevendeurs",
      label: t("newResellers"),
      done: formatNombre(commercial.nouveaux_revendeurs_mois),
    },
  ] as const;

  const onSubmit = handleSubmit(async (values) => {
    setFailed(false);

    const failure = await enregistrerObjectif(
      commercial.id,
      mois,
      {
        chiffre_affaires: versNombre(values.chiffreAffaires),
        visites: versNombre(values.visites),
        nouveaux_revendeurs: versNombre(values.nouveauxRevendeurs),
      },
      user.id,
    );

    if (failure) {
      setFailed(true);
      return;
    }

    onDone();
    onClose();
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      {fields.map((field) => (
        <Field key={field.name} data-invalid={Boolean(errors[field.name])}>
          <FieldLabel className="mb-1.5 block">{field.label}</FieldLabel>
          <Input
            {...register(field.name)}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            aria-invalid={errors[field.name] ? "true" : undefined}
          />
          {moisEnCours && (
            <FieldDescription>
              {t("done", { value: field.done })}
            </FieldDescription>
          )}
          <FieldError errors={[errors[field.name]]} />
        </Field>
      ))}

      {failed && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {tComptes("failed")}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={isSubmitting}
        >
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {t("save")}
        </Button>
      </DialogFooter>
    </form>
  );
}
