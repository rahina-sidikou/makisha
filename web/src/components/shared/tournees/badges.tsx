import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { StatutArret, StatutLivraison, StatutTournee } from "@/lib/tournees";

const couleursTournee = { planifiee: "light", en_cours: "primary", terminee: "success", annulee: "dark" } as const;
const couleursLivraison = {
  planifiee: "light",
  en_cours: "primary",
  livree: "success",
  partielle: "warning",
  echouee: "error",
  annulee: "dark",
} as const;
const couleursArret = { prevu: "light", fait: "success", saute: "warning" } as const;

export function StatutTourneeBadge({ statut }: { statut: StatutTournee }) {
  const t = useTranslations("tournees.statuts");
  return (
    <Badge size="sm" color={couleursTournee[statut]}>
      {t(statut)}
    </Badge>
  );
}

export function StatutLivraisonBadge({ statut }: { statut: StatutLivraison }) {
  const t = useTranslations("tournees.livraisons.statuts");
  return (
    <Badge size="sm" color={couleursLivraison[statut]}>
      {t(statut)}
    </Badge>
  );
}

export function StatutArretBadge({ statut }: { statut: StatutArret }) {
  const t = useTranslations("tournees.arrets.statuts");
  return (
    <Badge size="sm" color={couleursArret[statut]}>
      {t(statut)}
    </Badge>
  );
}
