import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { RaisonNonConfirme } from "@/lib/terrain";

interface PassageBadgeProps {
  confirme: boolean;
  raison: RaisonNonConfirme | null;
}

/** « Passage confirmé » ou « Non confirmé · trop loin du point de vente ». */
export function PassageBadge({ confirme, raison }: PassageBadgeProps) {
  const t = useTranslations("terrain");

  return confirme ? (
    <Badge size="sm" color="success">
      {t("passage.confirme")}
    </Badge>
  ) : (
    <Badge size="sm" color="error">
      {t("passage.nonConfirme")}
      {raison && ` · ${t(`raisons.${raison}`)}`}
    </Badge>
  );
}
