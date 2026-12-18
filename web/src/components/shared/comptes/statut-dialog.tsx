import { useTranslations } from "@/i18n";
import {
  activerCompte,
  type Commercial,
  type CompteCible,
} from "@/lib/comptes";
import { formatMontant, formatNombre } from "@/utils/format";
import { ConfirmationDialog } from "./confirmation-dialog";

interface StatutDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  compte: CompteCible | null;
  /** Chiffres du commercial : ce qu'il reste à régler avant de le désactiver. */
  commercial?: Commercial | null;
  onDone: () => void;
}

/** Désactiver un compte (l'accès est coupé tout de suite) ou le réactiver. */
export function StatutDialog({
  open,
  onOpenChange,
  compte,
  commercial = null,
  onDone,
}: StatutDialogProps) {
  const t = useTranslations("comptes.statut");

  if (!compte) return null;

  const desactiver = compte.actif;
  const rappels = commercial
    ? [
        {
          key: "stock",
          attention: commercial.stock_embarque > 0,
          label: t("stock"),
          value: t("stockValue", { quantite: commercial.stock_embarque }),
        },
        {
          key: "especes",
          attention: commercial.especes_a_reverser > 0,
          label: t("cash"),
          value: formatMontant(commercial.especes_a_reverser),
        },
        {
          key: "revendeurs",
          attention: commercial.nb_revendeurs > 0,
          label: t("resellers"),
          value: formatNombre(commercial.nb_revendeurs),
        },
      ]
    : [];

  return (
    <ConfirmationDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t(desactiver ? "deactivateTitle" : "reactivateTitle", {
        name: compte.nom_complet,
      })}
      description={t(
        desactiver ? "deactivateDescription" : "reactivateDescription",
      )}
      confirmLabel={t(desactiver ? "deactivate" : "reactivate")}
      destructive={desactiver}
      action={() => activerCompte(compte.id, !desactiver)}
      onDone={onDone}
    >
      {desactiver && rappels.length > 0 && (
        <div className="rounded-xl border border-gray-200 dark:border-gray-800">
          <p className="border-b border-gray-200 px-4 py-3 text-sm font-medium text-gray-800 dark:border-gray-800 dark:text-white/90">
            {t("reminder")}
          </p>
          <dl className="divide-y divide-gray-200 dark:divide-gray-800">
            {rappels.map((rappel) => (
              <div
                key={rappel.key}
                className="flex items-center justify-between gap-4 px-4 py-3"
              >
                <dt className="text-sm text-gray-500 dark:text-gray-400">
                  {rappel.label}
                </dt>
                <dd
                  className={
                    rappel.attention
                      ? "text-sm font-semibold text-amber-600 dark:text-orange-400"
                      : "text-sm font-medium text-gray-800 dark:text-white/90"
                  }
                >
                  {rappel.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </ConfirmationDialog>
  );
}
