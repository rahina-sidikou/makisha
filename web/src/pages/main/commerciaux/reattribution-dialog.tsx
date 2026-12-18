import { LoadFailure } from "@/components/shared/load-failure";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { InfoCircleIcon, OctagonAlertIcon } from "@/icons";
import {
  chargerPortefeuille,
  reattribuerRevendeurs,
  type Commercial,
} from "@/lib/comptes";
import { formatMontant } from "@/utils/format";
import { useState } from "react";

interface ReattributionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Commercial dont on confie les revendeurs à quelqu'un d'autre. */
  commercial: Commercial | null;
  commerciaux: Commercial[];
  onDone: () => void;
}

/** Confier tout ou partie du portefeuille d'un commercial à un autre. */
export function ReattributionDialog({
  open,
  onOpenChange,
  commercial,
  commerciaux,
  onDone,
}: ReattributionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-xl">
        {commercial && (
          <Reattribution
            key={commercial.id}
            commercial={commercial}
            commerciaux={commerciaux}
            onDone={onDone}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface ReattributionProps {
  commercial: Commercial;
  commerciaux: Commercial[];
  onDone: () => void;
  onClose: () => void;
}

// Monté avec la fenêtre : tout est coché à chaque ouverture.
function Reattribution({
  commercial,
  commerciaux,
  onDone,
  onClose,
}: ReattributionProps) {
  const t = useTranslations("commerciaux.reattribution");
  const tComptes = useTranslations("comptes");
  const tCommon = useTranslations("common");

  const { data, failed, loading, reload } = useRemoteData(
    chargerPortefeuille,
    commercial.id,
  );

  const [cibleId, setCibleId] = useState<string | null>(null);
  // On retient les revendeurs décochés : par défaut, tout le portefeuille part.
  const [exclus, setExclus] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);

  const cibles = commerciaux.filter(
    (autre) =>
      autre.id !== commercial.id && autre.actif && autre.deleted_at === null,
  );
  const revendeurs = data ?? [];
  const choisis = revendeurs.filter((revendeur) => !exclus.has(revendeur.id));

  const toggle = (id: string, checked: boolean) => {
    const next = new Set(exclus);
    if (checked) next.delete(id);
    else next.add(id);
    setExclus(next);
  };

  const confirm = async () => {
    if (!cibleId || choisis.length === 0) return;

    setPending(true);
    setActionFailed(false);

    const failure = await reattribuerRevendeurs(
      choisis.map((revendeur) => revendeur.id),
      cibleId,
    );
    setPending(false);

    if (failure) {
      setActionFailed(true);
      return;
    }

    onDone();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>
          {t("description", { name: commercial.nom_complet })}
        </DialogDescription>
      </DialogHeader>

      {loading ? (
        <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-11 bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-40 bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed ? (
        <LoadFailure onRetry={reload} />
      ) : revendeurs.length === 0 ? (
        <Alert variant="info">
          <InfoCircleIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {t("empty")}
          </AlertDescription>
        </Alert>
      ) : cibles.length === 0 ? (
        <Alert variant="warning">
          <InfoCircleIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {t("noTarget")}
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("target")}</FieldLabel>
            <OptionSelect
              value={cibleId}
              onChange={setCibleId}
              placeholder={t("targetPlaceholder")}
              options={cibles.map((cible) => ({
                value: cible.id,
                label: cible.code_agent
                  ? `${cible.nom_complet} · ${cible.code_agent}`
                  : cible.nom_complet,
              }))}
            />
          </Field>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-400">
                {t("resellers")}
              </p>
              <p className="text-sm text-gray-500 tabular-nums dark:text-gray-400">
                {t("selected", {
                  count: choisis.length,
                  total: revendeurs.length,
                })}
              </p>
            </div>

            <div className="rounded-xl border border-gray-200 dark:border-gray-800">
              <label className="flex cursor-pointer items-center gap-3 border-b border-gray-200 px-4 py-3 text-sm font-medium text-gray-800 dark:border-gray-800 dark:text-white/90">
                <Checkbox
                  checked={choisis.length === revendeurs.length}
                  indeterminate={
                    choisis.length > 0 && choisis.length < revendeurs.length
                  }
                  onCheckedChange={(checked) =>
                    setExclus(
                      checked
                        ? new Set()
                        : new Set(revendeurs.map((revendeur) => revendeur.id)),
                    )
                  }
                  // La case est un élément ARIA : l'étiquette qui l'entoure ne lui donne pas son nom.
                  aria-label={t("selectAll")}
                />
                {t("selectAll")}
              </label>

              <ul className="max-h-64 divide-y divide-gray-200 overflow-y-auto dark:divide-gray-800">
                {revendeurs.map((revendeur) => (
                  <li key={revendeur.id}>
                    <label className="flex cursor-pointer items-center gap-3 px-4 py-3">
                      <Checkbox
                        checked={!exclus.has(revendeur.id)}
                        onCheckedChange={(checked) =>
                          toggle(revendeur.id, checked)
                        }
                        aria-label={revendeur.nom}
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
                          {revendeur.nom}
                        </span>
                        {revendeur.zone_nom && (
                          <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                            {revendeur.zone_nom}
                          </span>
                        )}
                      </span>
                      {revendeur.total_du > 0 && (
                        <span className="shrink-0 text-xs font-medium text-amber-600 dark:text-orange-400">
                          {t("due", {
                            amount: formatMontant(revendeur.total_du),
                          })}
                        </span>
                      )}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </>
      )}

      {actionFailed && (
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
          disabled={pending}
        >
          {tCommon("cancel")}
        </Button>
        <Button
          type="button"
          onClick={confirm}
          disabled={pending || !cibleId || choisis.length === 0}
        >
          {t("submit", { count: cibleId ? choisis.length : 0 })}
        </Button>
      </DialogFooter>
    </div>
  );
}
