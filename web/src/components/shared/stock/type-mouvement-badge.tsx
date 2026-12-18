import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { TypeMouvement } from "@/lib/stock";

// Vert : le stock entre ; bleu : il circule ; rouge : il sort pour de bon.
const couleurs = {
  reception: "success",
  retour: "success",
  transfert: "info",
  chargement: "info",
  dechargement: "info",
  livraison: "primary",
  perte: "error",
  peremption: "error",
  ajustement: "warning",
} as const;

export function TypeMouvementBadge({ type }: { type: TypeMouvement }) {
  const t = useTranslations("stock.types");
  return (
    <Badge size="sm" color={couleurs[type]}>
      {t(type)}
    </Badge>
  );
}
