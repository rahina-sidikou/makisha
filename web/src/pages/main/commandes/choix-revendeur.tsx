import { SearchInput } from "@/components/shared/search-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import type { RevendeurChoix } from "@/lib/commandes";
import { formatMontant, formatTelephone } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";

interface ChoixRevendeurProps {
  revendeurs: RevendeurChoix[];
  choisi: RevendeurChoix | null;
  /** Absent : le revendeur ne peut plus changer (commande existante). */
  onChange?: (revendeur: RevendeurChoix | null) => void;
}

/** Trouver le revendeur en tapant son nom, son code ou son téléphone. */
export function ChoixRevendeur({ revendeurs, choisi, onChange }: ChoixRevendeurProps) {
  const t = useTranslations("commandes.formulaire.revendeur");
  const [recherche, setRecherche] = useState("");

  if (choisi) {
    return (
      <div className="grid gap-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="font-medium text-gray-800 dark:text-white/90">{choisi.nom}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {[choisi.code, choisi.zone_nom, formatTelephone(choisi.telephone)].filter(Boolean).join(" · ")}
            </p>
          </div>
          {onChange && (
            <Button type="button" variant="outline" size="sm" onClick={() => onChange(null)}>
              {t("changer")}
            </Button>
          )}
        </div>
        <dl className="grid grid-cols-3 gap-2 text-sm">
          <div>
            <dt className="text-xs text-gray-500 dark:text-gray-400">{t("doit")}</dt>
            <dd className="font-medium tabular-nums">{formatMontant(choisi.encours)}</dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500 dark:text-gray-400">{t("plafond")}</dt>
            <dd className="font-medium tabular-nums">
              {choisi.plafond_credit > 0 ? formatMontant(choisi.plafond_credit) : t("comptant")}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-gray-500 dark:text-gray-400">{t("retard")}</dt>
            <dd className={choisi.en_retard > 0 ? "font-semibold text-red-600 tabular-nums dark:text-red-400" : "font-medium tabular-nums"}>
              {formatMontant(choisi.en_retard)}
            </dd>
          </div>
        </dl>
      </div>
    );
  }

  const trouves = revendeurs
    .filter((r) => matchesSearch(recherche, [r.nom, r.code], r.telephone))
    .slice(0, 8);

  return (
    <div className="grid gap-3">
      <SearchInput value={recherche} onChange={setRecherche} placeholder={t("recherche")} />
      <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
        {trouves.length === 0 ? (
          <li className="px-4 py-3 text-sm text-gray-500 dark:text-gray-400">{t("aucun")}</li>
        ) : (
          trouves.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onChange?.(r)}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-start transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03]"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">{r.nom}</span>
                  <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                    {[r.code, r.zone_nom].filter(Boolean).join(" · ")}
                  </span>
                </span>
                {r.statut === "suspendu" && (
                  <Badge size="sm" color="dark">
                    {t("suspendu")}
                  </Badge>
                )}
              </button>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
