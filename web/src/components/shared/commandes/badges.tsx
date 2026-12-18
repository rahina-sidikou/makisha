import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { StatutCommande, StatutPaiement } from "@/lib/commandes";

const couleursStatut = {
  devis: "light",
  confirmee: "info",
  en_preparation: "warning",
  en_livraison: "primary",
  livree: "success",
  annulee: "dark",
} as const;

const couleursPaiement = { impaye: "error", partiel: "warning", paye: "success" } as const;

/** Où en est la commande : devis, confirmée, en préparation… */
export function StatutCommandeBadge({ statut }: { statut: StatutCommande }) {
  const t = useTranslations("commandes.statuts");
  return (
    <Badge size="sm" color={couleursStatut[statut]}>
      {t(statut)}
    </Badge>
  );
}

/** Payée, en partie, pas encore — « en retard » quand l'échéance est passée. */
export function PaiementBadge({ statut, enRetard }: { statut: StatutPaiement; enRetard: boolean }) {
  const t = useTranslations("commandes.paiements");
  return (
    <Badge size="sm" color={enRetard ? "error" : couleursPaiement[statut]}>
      {enRetard ? t("retard") : t(statut)}
    </Badge>
  );
}
