import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { GraviteAlerte, StatutAlerte } from "@/lib/alertes";

const couleursGravite = { critique: "error", attention: "warning", info: "info" } as const;
const couleursStatut = { ouverte: "primary", vue: "light", resolue: "success" } as const;

export function GraviteBadge({ gravite }: { gravite: GraviteAlerte }) {
  const t = useTranslations("alertes.gravites");
  return (
    <Badge size="sm" color={couleursGravite[gravite]}>
      {t(gravite)}
    </Badge>
  );
}

export function StatutAlerteBadge({ statut }: { statut: StatutAlerte }) {
  const t = useTranslations("alertes.statuts");
  return (
    <Badge size="sm" color={couleursStatut[statut]}>
      {t(statut)}
    </Badge>
  );
}
