import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { StatutPaiement, StatutRelance } from "@/lib/paiements";

const couleursPaiement = { en_attente: "warning", confirme: "success", rejete: "error" } as const;
const couleursRelance = { planifiee: "light", envoyee: "success", echouee: "error", annulee: "dark" } as const;

export function StatutPaiementBadge({ statut }: { statut: StatutPaiement }) {
  const t = useTranslations("paiements.statuts");
  return (
    <Badge size="sm" color={couleursPaiement[statut]}>
      {t(statut)}
    </Badge>
  );
}

export function StatutRelanceBadge({ statut }: { statut: StatutRelance }) {
  const t = useTranslations("relances.statuts");
  return (
    <Badge size="sm" color={couleursRelance[statut]}>
      {t(statut)}
    </Badge>
  );
}
