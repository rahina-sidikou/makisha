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
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon, RegenerateIcon } from "@/icons";
import {
  genererMotDePasse,
  reinitialiserMotDePasse,
  type ActionFailure,
  type CompteCible,
} from "@/lib/comptes";
import { formatTelephone } from "@/utils/format";
import { useState, type FormEvent } from "react";
import { IdentifiantsPanel } from "./identifiants-panel";
import { motDePasseError } from "./schema";

interface MotDePasseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  compte: CompteCible | null;
  onDone: () => void;
}

/** Donner un nouveau mot de passe provisoire à quelqu'un. */
export function MotDePasseDialog({
  open,
  onOpenChange,
  compte,
  onDone,
}: MotDePasseDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {compte && (
          <Reinitialisation
            key={compte.id}
            compte={compte}
            onDone={onDone}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface ReinitialisationProps {
  compte: CompteCible;
  onDone: () => void;
  onClose: () => void;
}

// Monté avec la fenêtre : un mot de passe neuf à chaque ouverture.
function Reinitialisation({ compte, onDone, onClose }: ReinitialisationProps) {
  const t = useTranslations("comptes.password");
  const tRoot = useTranslations("comptes");
  const tValidation = useTranslations("comptes.validation");
  const tCommon = useTranslations("common");

  const [motDePasse, setMotDePasse] = useState(() => genererMotDePasse());
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  const error = motDePasseError(motDePasse, tValidation);
  const identifiant =
    compte.role === "commercial"
      ? compte.telephone
        ? formatTelephone(compte.telephone)
        : ""
      : (compte.email ?? "");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (error) return;

    setPending(true);
    setFailure(null);

    const result = await reinitialiserMotDePasse(compte.id, motDePasse);
    setPending(false);

    if (result) {
      setFailure(result);
      return;
    }

    onDone();
    setDone(true);
  };

  if (done) {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("doneTitle")}</DialogTitle>
          <DialogDescription>
            {t("doneDescription", { name: compte.nom_complet })}
          </DialogDescription>
        </DialogHeader>

        <IdentifiantsPanel identifiant={identifiant} motDePasse={motDePasse} />

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t("done")}
          </Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>
          {t("description", { name: compte.nom_complet })}
        </DialogDescription>
      </DialogHeader>

      <Field data-invalid={Boolean(error)}>
        <FieldLabel className="mb-1.5 block">{t("label")}</FieldLabel>
        <InputGroup>
          <InputGroupInput
            value={motDePasse}
            onChange={(event) => setMotDePasse(event.target.value)}
            type="text"
            autoComplete="off"
            spellCheck={false}
            className="font-mono"
            aria-invalid={error ? "true" : undefined}
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="xs"
              onClick={() => setMotDePasse(genererMotDePasse())}
            >
              <RegenerateIcon />
              {t("generate")}
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        {error && <FieldError>{error}</FieldError>}
      </Field>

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
          disabled={pending}
        >
          {tCommon("cancel")}
        </Button>
        <Button type="submit" disabled={pending || Boolean(error)}>
          {t("submit")}
        </Button>
      </DialogFooter>
    </form>
  );
}
