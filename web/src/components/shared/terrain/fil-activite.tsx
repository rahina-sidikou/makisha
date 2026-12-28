import { PassageBadge } from "@/components/shared/terrain/passage-badge";
import { useTranslations } from "@/i18n";
import type { Activite, MotifSansResultat, RaisonNonConfirme } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatDepuis, formatDistance, formatDuree, formatHeure, formatMontant } from "@/utils/format";

// Couleur du repère de chaque ligne du fil.
const repere: Record<Activite["type"], string> = {
  debut_journee: "bg-green-500",
  fin_journee: "bg-gray-400 dark:bg-gray-500",
  arrivee: "bg-brand-500",
  depart: "bg-brand-300",
  commande: "bg-green-500",
  encaissement: "bg-green-500",
  livraison: "bg-green-500",
  releve_stock: "bg-brand-500",
  nouveau_revendeur: "bg-green-500",
  arret_saute: "bg-red-500",
};

/**
 * Fil d'activité : tout ce que le commercial a fait, dans l'ordre et avec
 * l'heure. Avec `agent_nom`, le fil de toute l'équipe (vue d'ensemble).
 */
export function FilActivite({ activites }: { activites: (Activite & { agent_nom?: string })[] }) {
  const t = useTranslations("terrain.activites");
  const tMotifs = useTranslations("terrain.motifs");

  const decrire = (activite: Activite) => {
    const revendeur = activite.revendeur_nom ?? "—";
    switch (activite.type) {
      case "arrivee":
        return t("arrivee", { revendeur });
      case "depart":
        return activite.motif
          ? t("departSansResultat", {
              revendeur,
              duree: formatDuree(activite.duree_minutes ?? 0),
              motif: tMotifs(activite.motif as MotifSansResultat),
            })
          : t("depart", { revendeur, duree: formatDuree(activite.duree_minutes ?? 0) });
      case "commande":
        return t("commande", {
          numero: activite.libelle ?? "",
          revendeur,
          montant: formatMontant(activite.montant ?? 0),
        });
      case "encaissement":
        return t("encaissement", {
          montant: formatMontant(activite.montant ?? 0),
          mode: activite.libelle ?? "",
          revendeur,
        });
      case "livraison":
      case "releve_stock":
      case "nouveau_revendeur":
      case "arret_saute":
        return t(activite.type, { revendeur });
      default:
        return t(activite.type);
    }
  };

  if (activites.length === 0) {
    return <p className="text-sm text-gray-500 dark:text-gray-400">{t("vide")}</p>;
  }

  return (
    <ol className="relative grid gap-5 before:absolute before:inset-y-1 before:start-[64px] before:w-px before:bg-gray-200 dark:before:bg-gray-800">
      {activites.map((activite, index) => (
        <li key={`${activite.moment}-${activite.type}-${index}`} className="relative flex gap-4">
          <span className="w-11 shrink-0 pt-0.5 text-end text-sm font-medium text-gray-500 tabular-nums dark:text-gray-400">
            {formatHeure(activite.moment)}
          </span>
          <span
            className={cn(
              "relative z-1 mt-1.5 size-2.5 shrink-0 rounded-full ring-4 ring-white dark:ring-gray-900",
              repere[activite.type],
            )}
          />
          <div className="grid min-w-0 gap-1.5">
            {activite.agent_nom && (
              <p className="text-xs text-gray-500 dark:text-gray-400">
                {activite.agent_nom} · {formatDepuis(activite.moment)}
              </p>
            )}
            <p className="text-sm text-gray-800 dark:text-white/90">{decrire(activite)}</p>
            {activite.type === "arrivee" && activite.confirme !== null && (
              <div className="flex flex-wrap items-center gap-2">
                <PassageBadge
                  confirme={activite.confirme}
                  raison={activite.confirme ? null : (activite.motif as RaisonNonConfirme | null)}
                />
                {activite.distance_m !== null && (
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t("aDistance", { distance: formatDistance(activite.distance_m) })}
                  </span>
                )}
              </div>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
