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
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { useAuth } from "@/contexts";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon, RegenerateIcon } from "@/icons";
import {
  creerCompte,
  genererMotDePasse,
  LANGUES,
  modifierCompte,
  prochainCodeAgent,
  type ActionFailure,
  type CompteCible,
  type Responsable,
  type RoleCompte,
  type Zone,
} from "@/lib/comptes";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { IdentifiantsPanel } from "./identifiants-panel";
import {
  AUCUN,
  createCompteSchema,
  sansEspaces,
  type CompteFormValues,
} from "./schema";

interface CompteFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Compte à modifier ; absent pour une création. */
  compte?: CompteCible | null;
  /** Rôles proposés. S'il n'y en a qu'un, le choix du rôle est masqué. */
  roles: readonly RoleCompte[];
  zones: Zone[];
  responsables: Responsable[];
  onSaved: () => void;
}

/** Créer ou modifier un compte (commercial, superviseur, administrateur). */
export function CompteFormDialog({
  open,
  onOpenChange,
  compte = null,
  ...rest
}: CompteFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        <CompteForm
          key={compte?.id ?? "nouveau"}
          compte={compte}
          onClose={() => onOpenChange(false)}
          {...rest}
        />
      </DialogContent>
    </Dialog>
  );
}

interface CompteFormProps {
  compte: CompteCible | null;
  roles: readonly RoleCompte[];
  zones: Zone[];
  responsables: Responsable[];
  onSaved: () => void;
  onClose: () => void;
}

interface Created {
  identifiant: string;
  motDePasse: string;
}

// « 90123456 » ou « +22790123456 » → « 90 12 34 56 »
const telephoneLisible = (telephone: string) =>
  sansEspaces(telephone)
    .slice(-8)
    .replace(/(\d{2})(?=\d)/g, "$1 ");

// Monté avec la fenêtre : le formulaire repart de zéro à chaque ouverture.
function CompteForm({
  compte,
  roles,
  zones,
  responsables,
  onSaved,
  onClose,
}: CompteFormProps) {
  const t = useTranslations("comptes.form");
  const tRoot = useTranslations("comptes");
  const tValidation = useTranslations("comptes.validation");
  const tLangues = useTranslations("comptes.langues");
  const tRoles = useTranslations("roles");
  const tCommon = useTranslations("common");
  const { user } = useAuth();

  const creation = compte === null;
  const zoneActuelle = zones.find((zone) => zone.id === compte?.zone_id);

  const [initialPassword] = useState(() => genererMotDePasse());
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [prochainCode, setProchainCode] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<CompteFormValues>({
    resolver: zodResolver(createCompteSchema(tValidation, creation)),
    defaultValues: {
      // À la création, le rôle le moins puissant : on ne crée pas un administrateur par mégarde.
      role:
        compte?.role ??
        (roles.includes("commercial") ? "commercial" : roles[0]),
      nomComplet: compte?.nom_complet ?? "",
      email: compte?.email ?? "",
      telephone: compte?.telephone ? telephoneLisible(compte.telephone) : "",
      langue: compte?.langue ?? "fr",
      codeAgent: compte?.code_agent ?? "",
      regionId: zoneActuelle?.regionId ?? AUCUN,
      zoneId:
        zoneActuelle && zoneActuelle.id !== zoneActuelle.regionId
          ? zoneActuelle.id
          : AUCUN,
      superviseurId:
        compte?.superviseur_id ??
        (creation &&
        user &&
        responsables.some((responsable) => responsable.id === user.id)
          ? user.id
          : AUCUN),
      motDePasse: creation ? initialPassword : "",
    },
    mode: "onTouched",
  });

  const role = useWatch({ control, name: "role" });
  const regionId = useWatch({ control, name: "regionId" });
  const commercial = role === "commercial";

  // Le prochain code libre, proposé quand le champ reste vide.
  useEffect(() => {
    let cancelled = false;

    void prochainCodeAgent().then((code) => {
      if (!cancelled) setProchainCode(code);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const regionOptions = [
    { value: AUCUN, label: t("noRegion") },
    ...zones
      .filter((zone) => zone.niveau === "region")
      .map((zone) => ({ value: zone.id, label: zone.nom })),
  ];

  const zoneOptions = [
    { value: AUCUN, label: t("wholeRegion") },
    ...zones
      .filter((zone) => zone.regionId === regionId && zone.id !== regionId)
      .map((zone) => ({ value: zone.id, label: zone.nom })),
  ];

  const superviseurOptions = [
    { value: AUCUN, label: t("noSupervisor") },
    ...responsables
      .filter(
        (responsable) =>
          responsable.actif || responsable.id === compte?.superviseur_id,
      )
      .map((responsable) => ({
        value: responsable.id,
        label: responsable.nom_complet,
      })),
  ];

  const onSubmit = handleSubmit(async (values) => {
    setFailure(null);

    const pourCommercial = values.role === "commercial";
    const zoneId =
      !pourCommercial || values.regionId === AUCUN
        ? null
        : values.zoneId === AUCUN
          ? values.regionId
          : values.zoneId;

    const payload = {
      role: values.role,
      nomComplet: values.nomComplet,
      email: values.email,
      telephone: values.telephone,
      langue: values.langue,
      codeAgent: values.codeAgent,
      zoneId,
      superviseurId:
        values.superviseurId === AUCUN ? null : values.superviseurId,
    };

    const result = compte
      ? await modifierCompte(compte.id, payload, values.role !== compte.role)
      : await creerCompte(payload, values.motDePasse);

    if (result) {
      setFailure(result);
      return;
    }

    onSaved();

    if (compte) {
      onClose();
    } else {
      setCreated({
        identifiant: pourCommercial
          ? telephoneLisible(values.telephone)
          : values.email,
        motDePasse: values.motDePasse,
      });
    }
  });

  if (created) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("createdTitle")}</DialogTitle>
          <DialogDescription>
            {t(commercial ? "createdCommercial" : "createdSiege")}
          </DialogDescription>
        </DialogHeader>

        <IdentifiantsPanel
          identifiant={created.identifiant}
          motDePasse={created.motDePasse}
        />

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t("done")}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle>
          {creation
            ? t(roles.length === 1 ? "createCommercial" : "createTitle")
            : t("editTitle")}
        </DialogTitle>
        <DialogDescription>
          {t(commercial ? "commercialHint" : "siegeHint")}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-5 sm:grid-cols-2">
        {roles.length > 1 && (
          <Field className="sm:col-span-2">
            <FieldLabel className="mb-1.5 block">{t("role")}</FieldLabel>
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <OptionSelect
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  options={roles.map((value) => ({
                    value,
                    label: tRoles(value),
                  }))}
                />
              )}
            />
            {compte && role !== compte.role && (
              <FieldDescription>{t("roleChangeHint")}</FieldDescription>
            )}
          </Field>
        )}

        <Field className="sm:col-span-2" data-invalid={Boolean(errors.nomComplet)}>
          <FieldLabel className="mb-1.5 block">{t("name")}</FieldLabel>
          <Input
            {...register("nomComplet")}
            autoComplete="off"
            placeholder={t("namePlaceholder")}
            aria-invalid={errors.nomComplet ? "true" : undefined}
          />
          <FieldError errors={[errors.nomComplet]} />
        </Field>

        {!commercial && (
          <Field className="sm:col-span-2" data-invalid={Boolean(errors.email)}>
            <FieldLabel className="mb-1.5 block">{t("email")}</FieldLabel>
            <Input
              {...register("email")}
              type="email"
              autoComplete="off"
              placeholder={t("emailPlaceholder")}
              aria-invalid={errors.email ? "true" : undefined}
            />
            <FieldDescription>{t("emailHint")}</FieldDescription>
            <FieldError errors={[errors.email]} />
          </Field>
        )}

        <Field
          className={commercial ? undefined : "sm:col-span-2"}
          data-invalid={Boolean(errors.telephone)}
        >
          <FieldLabel className="mb-1.5 block">
            {t(commercial ? "phone" : "phoneOptional")}
          </FieldLabel>
          <Input
            {...register("telephone")}
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder={t("phonePlaceholder")}
            aria-invalid={errors.telephone ? "true" : undefined}
          />
          {commercial && <FieldDescription>{t("phoneHint")}</FieldDescription>}
          <FieldError errors={[errors.telephone]} />
        </Field>

        {commercial && (
          <>
            <Field data-invalid={Boolean(errors.codeAgent)}>
              <FieldLabel className="mb-1.5 block">{t("code")}</FieldLabel>
              <Input
                {...register("codeAgent")}
                autoComplete="off"
                className="uppercase placeholder:normal-case"
                placeholder={prochainCode ?? undefined}
                aria-invalid={errors.codeAgent ? "true" : undefined}
              />
              <FieldDescription>{t("codeHint")}</FieldDescription>
              <FieldError errors={[errors.codeAgent]} />
            </Field>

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
                    onBlur={field.onBlur}
                    options={regionOptions}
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
                    onBlur={field.onBlur}
                    options={zoneOptions}
                    disabled={regionId === AUCUN}
                  />
                )}
              />
            </Field>

            <Field>
              <FieldLabel className="mb-1.5 block">
                {t("supervisor")}
              </FieldLabel>
              <Controller
                control={control}
                name="superviseurId"
                render={({ field }) => (
                  <OptionSelect
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    options={superviseurOptions}
                  />
                )}
              />
            </Field>

            <Field>
              <FieldLabel className="mb-1.5 block">{t("language")}</FieldLabel>
              <Controller
                control={control}
                name="langue"
                render={({ field }) => (
                  <OptionSelect
                    value={field.value}
                    onChange={field.onChange}
                    onBlur={field.onBlur}
                    options={LANGUES.map((value) => ({
                      value,
                      label: tLangues(value),
                    }))}
                  />
                )}
              />
              <FieldDescription>{t("languageHint")}</FieldDescription>
            </Field>
          </>
        )}

        {creation && (
          <Field className="sm:col-span-2" data-invalid={Boolean(errors.motDePasse)}>
            <FieldLabel className="mb-1.5 block">{t("password")}</FieldLabel>
            <InputGroup>
              <InputGroupInput
                {...register("motDePasse")}
                type="text"
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
                aria-invalid={errors.motDePasse ? "true" : undefined}
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="xs"
                  onClick={() =>
                    setValue("motDePasse", genererMotDePasse(), {
                      shouldValidate: true,
                    })
                  }
                >
                  <RegenerateIcon />
                  {t("generate")}
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <FieldDescription>{t("passwordHint")}</FieldDescription>
            <FieldError errors={[errors.motDePasse]} />
          </Field>
        )}
      </div>

      {failure && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {failure.message ?? tRoot("failed")}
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
          {creation ? t("create") : tCommon("saveChanges")}
        </Button>
      </DialogFooter>
    </form>
  );
}
