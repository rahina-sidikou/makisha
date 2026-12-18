import { Button } from "@/components/ui/button";
import { useTranslations } from "@/i18n";
import { ChevronDownIcon, RegenerateIcon } from "@/icons";
import type { CommercialCarte, RevendeurCarte, Visite } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatDepuis, formatHeure, formatNombre } from "@/utils/format";
import { useState } from "react";
import { COULEUR_FRAICHEUR, FRAICHEURS, type Fraicheur } from "./data";

export interface MembreEquipe {
  commercial: CommercialCarte;
  fraicheur: Fraicheur;
  nbVisites: number;
}

interface PanneauApercuProps {
  equipe: MembreEquipe[];
  visites: Visite[];
  sansPosition: RevendeurCarte[];
  chargeLe: number;
  onCommercial: (id: string) => void;
  onVisite: (visite: Visite) => void;
  onActualiser: () => void;
}

/** Vue d'ensemble de la journée : l'équipe, les passages à vérifier. */
export function PanneauApercu({
  equipe,
  visites,
  sansPosition,
  chargeLe,
  onCommercial,
  onVisite,
  onActualiser,
}: PanneauApercuProps) {
  const t = useTranslations("carte.apercu");
  const tRaisons = useTranslations("terrain.raisons");
  const [voirSansPosition, setVoirSansPosition] = useState(false);

  const aVerifier = visites.filter((visite) => !visite.passage_confirme).reverse();
  const surLeTerrain = equipe.filter((membre) => membre.commercial.journee_en_cours).length;
  // Les plus récemment vus en haut, ceux qui ne sont pas en journée en bas.
  const triee = [...equipe].sort(
    (a, b) =>
      FRAICHEURS.indexOf(a.fraicheur) - FRAICHEURS.indexOf(b.fraicheur) ||
      a.commercial.nom_complet.localeCompare(b.commercial.nom_complet, "fr"),
  );

  const chiffres = [
    { label: t("surLeTerrain"), value: `${surLeTerrain}/${equipe.length}`, alerte: false },
    { label: t("visites"), value: formatNombre(visites.length), alerte: false },
    { label: t("aVerifier"), value: formatNombre(aVerifier.length), alerte: aVerifier.length > 0 },
  ];

  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-5 py-4 dark:border-gray-800">
        <div>
          <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">{t("title")}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("misAJour", { heure: formatHeure(new Date(chargeLe).toISOString()) })}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={onActualiser}
          aria-label={t("actualiser")}
        >
          <RegenerateIcon />
        </Button>
      </div>

      <div className="custom-scrollbar grid flex-1 content-start gap-6 overflow-y-auto p-5">
        <dl className="grid grid-cols-3 gap-2">
          {chiffres.map(({ label, value, alerte }) => (
            <div
              key={label}
              className={cn(
                "rounded-xl px-3 py-2.5",
                alerte ? "bg-red-50 dark:bg-red-500/15" : "bg-gray-50 dark:bg-white/[0.03]",
              )}
            >
              <dd
                className={cn(
                  "text-lg font-semibold tabular-nums",
                  alerte ? "text-red-600 dark:text-red-400" : "text-gray-800 dark:text-white/90",
                )}
              >
                {value}
              </dd>
              <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
            </div>
          ))}
        </dl>

        <section className="grid gap-2">
          <h3 className="text-sm font-medium text-gray-800 dark:text-white/90">{t("equipe")}</h3>
          {triee.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("equipeVide")}</p>
          ) : (
            <ul className="-mx-2 grid">
              {triee.map(({ commercial, fraicheur, nbVisites }) => (
                <li key={commercial.id}>
                  <button
                    type="button"
                    onClick={() => onCommercial(commercial.id)}
                    className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-start transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03]"
                  >
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ background: COULEUR_FRAICHEUR[fraicheur] }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-gray-800 dark:text-white/90">
                        {commercial.nom_complet}
                      </span>
                      <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                        {fraicheur === "horsJournee" || !commercial.position
                          ? t("pasEnJournee")
                          : [
                              commercial.journee_en_cours
                                ? t("vuIlYa", { depuis: formatDepuis(commercial.position.capture_le) })
                                : t("journeeTerminee"),
                              t("nbVisites", { count: nbVisites }),
                            ].join(" · ")}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grid gap-2">
          <h3 className="text-sm font-medium text-gray-800 dark:text-white/90">
            {t("aVerifierTitre", { count: aVerifier.length })}
          </h3>
          {aVerifier.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("toutConfirme")}</p>
          ) : (
            <ul className="-mx-2 grid">
              {aVerifier.map((visite) => (
                <li key={visite.id}>
                  <button
                    type="button"
                    onClick={() => onVisite(visite)}
                    className="grid w-full gap-0.5 rounded-lg px-2 py-2 text-start transition-colors hover:bg-gray-50 focus-visible:bg-gray-50 focus-visible:outline-none dark:hover:bg-white/[0.03] dark:focus-visible:bg-white/[0.03]"
                  >
                    <span className="truncate text-sm font-medium text-gray-800 dark:text-white/90">
                      {visite.revendeur_nom}
                    </span>
                    <span className="truncate text-xs text-gray-500 dark:text-gray-400">
                      {t("visitePar", {
                        agent: visite.agent_nom ?? "—",
                        heure: formatHeure(visite.arrivee_le),
                      })}
                      {visite.raison_non_confirme && (
                        <span className="text-red-600 dark:text-red-400">
                          {" · "}
                          {tRaisons(visite.raison_non_confirme)}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {sansPosition.length > 0 && (
          <section className="grid gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
            <button
              type="button"
              onClick={() => setVoirSansPosition((valeur) => !valeur)}
              aria-expanded={voirSansPosition}
              className="flex items-center justify-between gap-2 text-start text-sm text-gray-600 dark:text-gray-400"
            >
              {t("sansPosition", { count: sansPosition.length })}
              <ChevronDownIcon
                className={cn("size-4 shrink-0 transition-transform", voirSansPosition && "rotate-180")}
              />
            </button>
            {voirSansPosition && (
              <ul className="grid gap-1.5">
                {sansPosition.map((revendeur) => (
                  <li key={revendeur.id} className="text-sm">
                    <span className="font-medium text-gray-800 dark:text-white/90">{revendeur.nom}</span>
                    <span className="text-gray-500 dark:text-gray-400">
                      {" · "}
                      {revendeur.commercial_nom ?? t("sansCommercial")}
                    </span>
                  </li>
                ))}
                <li className="text-xs text-gray-500 dark:text-gray-400">{t("sansPositionAide")}</li>
              </ul>
            )}
          </section>
        )}
      </div>
    </>
  );
}
