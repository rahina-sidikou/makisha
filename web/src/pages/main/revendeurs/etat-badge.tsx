import { Badge } from "@/components/ui/badge";
import { useTranslations } from "@/i18n";
import type { NiveauRevendeur, Revendeur } from "@/lib/revendeurs";

const couleursEtat = {
  normal: "success",
  retard: "error",
  inactif: "warning",
  suspendu: "dark",
} as const;

const couleursNiveau: Record<NiveauRevendeur, "light" | "info" | "primary"> = {
  nouveau: "light",
  actif: "info",
  premium: "primary",
};

/** État du revendeur, en mots simples : à jour, impayé en retard, ne commande plus, suspendu. */
export function EtatBadge({ revendeur }: { revendeur: Pick<Revendeur, "etat" | "deleted_at"> }) {
  const t = useTranslations("revendeurs.etats");
  if (revendeur.deleted_at) {
    return (
      <Badge size="sm" color="light">
        {t("corbeille")}
      </Badge>
    );
  }
  return (
    <Badge size="sm" color={couleursEtat[revendeur.etat]}>
      {t(revendeur.etat)}
    </Badge>
  );
}

export function NiveauBadge({ niveau }: { niveau: NiveauRevendeur }) {
  const t = useTranslations("revendeurs.form.niveaux");
  return (
    <Badge size="sm" variant="light" color={couleursNiveau[niveau]}>
      {t(niveau)}
    </Badge>
  );
}
