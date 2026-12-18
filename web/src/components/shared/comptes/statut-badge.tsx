import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";

interface StatutBadgeProps {
  actif: boolean;
  deletedAt: string | null;
  motDePasseProvisoire?: boolean;
}

/** État d'un compte : actif, désactivé ou à la corbeille. */
export function StatutBadge({
  actif,
  deletedAt,
  motDePasseProvisoire = false,
}: StatutBadgeProps) {
  const t = useTranslations("comptes.status");

  if (deletedAt) {
    return (
      <Badge size="sm" color="gray">
        {t("archive")}
      </Badge>
    );
  }

  if (!actif) {
    return (
      <Badge size="sm" color="error">
        {t("inactif")}
      </Badge>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Badge size="sm" color="success">
        {t("actif")}
      </Badge>
      {motDePasseProvisoire && (
        <Badge size="sm" color="warning">
          {t("provisoire")}
        </Badge>
      )}
    </span>
  );
}
