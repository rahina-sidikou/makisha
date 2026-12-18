import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { tourneeNouvellePath, tourneePath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@/icons";
import { aujourdhuiNiamey } from "@/lib/terrain";
import type { Personne, Tournee } from "@/lib/tournees";
import { cn } from "@/utils";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { useState } from "react";
import { Link } from "react-router";
import { decaler, lundi, semaine } from "./data";

const couleurs = {
  planifiee: "border-s-gray-400 bg-gray-50 dark:bg-white/[0.03]",
  en_cours: "border-s-brand-500 bg-brand-50 dark:bg-brand-500/10",
  terminee: "border-s-green-500 bg-green-50 dark:bg-green-500/10",
  annulee: "border-s-gray-300 bg-gray-50 opacity-60 line-through dark:bg-white/[0.02]",
} as const;

/** Les tournées de la semaine : une ligne par commercial, une colonne par jour. */
export function Calendrier({ tournees, commerciaux }: { tournees: Tournee[]; commerciaux: Personne[] }) {
  const t = useTranslations("tournees.calendrier");
  const tStatuts = useTranslations("tournees.statuts");
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const [debut, setDebut] = useState(() => lundi(aujourdhuiNiamey()));
  const jours = semaine(debut);

  const dansLaSemaine = tournees.filter((x) => x.jour >= jours[0] && x.jour <= jours[6]);
  // Les commerciaux actifs, plus ceux qui ont une tournée cette semaine.
  const lignes = commerciaux.filter((c) => c.actif || dansLaSemaine.some((x) => x.agent_id === c.id));

  return (
    <Card className="gap-0 p-0 sm:p-0">
      <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 p-5 dark:border-gray-800">
        <div className="flex items-center gap-1">
          <Button type="button" size="icon-sm" variant="outline" aria-label={t("precedente")} onClick={() => setDebut(decaler(debut, -7))}>
            <ChevronLeftIcon data-flip-rtl />
          </Button>
          <Button type="button" size="icon-sm" variant="outline" aria-label={t("suivante")} onClick={() => setDebut(decaler(debut, 7))}>
            <ChevronRightIcon data-flip-rtl />
          </Button>
        </div>
        <p className="font-medium text-gray-800 dark:text-white/90">
          {t("semaine", { debut: format(parseISO(jours[0]), "d MMM", { locale: fr }), fin: format(parseISO(jours[6]), "d MMM yyyy", { locale: fr }) })}
        </p>
        {debut !== lundi(aujourdhui) && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setDebut(lundi(aujourdhui))}>
            {t("cetteSemaine")}
          </Button>
        )}
        <p className="ms-auto text-xs text-gray-500 dark:text-gray-400">{t("aide")}</p>
      </div>

      {lignes.length === 0 && (
        <p className="px-5 py-10 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucunCommercial")}</p>
      )}
      <div className={cn("relative max-w-full overflow-x-auto", lignes.length === 0 && "hidden")}>
        <table className="w-full min-w-[900px] table-fixed border-collapse text-sm">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-800">
              <th className="w-44 px-4 py-3 text-start text-xs font-medium text-gray-500 dark:text-gray-400">{t("commercial")}</th>
              {jours.map((jour) => (
                <th
                  key={jour}
                  className={cn(
                    "px-2 py-3 text-start text-xs font-medium",
                    jour === aujourdhui ? "text-brand-600 dark:text-brand-400" : "text-gray-500 dark:text-gray-400",
                  )}
                >
                  <span className="capitalize">{format(parseISO(jour), "EEE d", { locale: fr })}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-gray-800">
            {lignes.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 align-top font-medium text-gray-800 dark:text-white/90">
                  {c.nom_complet}
                  {!c.actif && <span className="block text-xs font-normal text-gray-500">{t("desactive")}</span>}
                </td>
                {jours.map((jour) => {
                  const duJour = dansLaSemaine.filter((x) => x.agent_id === c.id && x.jour === jour);
                  return (
                    <td key={jour} className={cn("h-20 px-1.5 py-1.5 align-top", jour === aujourdhui && "bg-brand-50/40 dark:bg-brand-500/5")}>
                      <div className="grid gap-1">
                        {duJour.map((x) => (
                          <Link
                            key={x.id}
                            to={tourneePath(x.id)}
                            className={cn(
                              "block rounded-md border-s-4 px-2 py-1.5 text-xs transition-colors hover:ring-1 hover:ring-brand-300",
                              couleurs[x.statut],
                            )}
                          >
                            <span className="block truncate font-medium text-gray-800 dark:text-white/90">
                              {x.nom ?? tStatuts(x.statut)}
                            </span>
                            <span className="block text-gray-500 dark:text-gray-400">
                              {t("progression", { faits: x.faits + x.sautes, total: x.nb_arrets })}
                            </span>
                            {x.a_charger > 0 && x.statut === "planifiee" && (
                              <span className="block font-medium text-amber-600 dark:text-amber-400">{t("aCharger")}</span>
                            )}
                            {x.echouees > 0 && (
                              <span className="block font-medium text-red-600 dark:text-red-400">
                                {t("echecs", { nombre: x.echouees })}
                              </span>
                            )}
                          </Link>
                        ))}
                        {duJour.length === 0 && c.actif && jour >= aujourdhui && (
                          <Link
                            to={`${tourneeNouvellePath}?agent=${c.id}&jour=${jour}`}
                            aria-label={t("planifier", { nom: c.nom_complet, jour })}
                            className="flex h-14 items-center justify-center rounded-md border border-dashed border-transparent text-gray-300 transition-colors hover:border-gray-300 hover:text-gray-500 dark:text-gray-700 dark:hover:border-gray-700 dark:hover:text-gray-400"
                          >
                            <PlusIcon className="size-4" />
                          </Link>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
