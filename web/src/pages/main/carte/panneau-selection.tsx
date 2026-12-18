import { CompteAvatar } from "@/components/shared/comptes/compte-avatar";
import { FilActivite } from "@/components/shared/terrain/fil-activite";
import { PassageBadge } from "@/components/shared/terrain/passage-badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { commercialPath, revendeurPath, stockEntrepotPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon } from "@/icons";
import type {
  CommercialCarte,
  Entrepot,
  JourneeDetaillee,
  RevendeurCarte,
  Visite,
} from "@/lib/terrain";
import { cn } from "@/utils";
import {
  formatDate,
  formatDepuis,
  formatHeure,
  formatKm,
  formatMontant,
  formatNombre,
  formatTelephone,
} from "@/utils/format";
import { Link } from "react-router";
import { COULEUR_ETAT, COULEUR_FRAICHEUR, type Fraicheur } from "./data";

export type ElementSelectionne =
  | { type: "commercial"; commercial: CommercialCarte; fraicheur: Fraicheur }
  | { type: "revendeur"; revendeur: RevendeurCarte }
  | { type: "entrepot"; entrepot: Entrepot };

interface PanneauSelectionProps {
  element: ElementSelectionne;
  /** Visites d'aujourd'hui (toutes) : on garde celles qui concernent le revendeur. */
  visites: Visite[];
  /** Journée d'aujourd'hui du commercial choisi (null s'il ne l'a pas démarrée). */
  journee: JourneeDetaillee | null;
  journeeEnChargement: boolean;
  onClose: () => void;
}

/** Le point cliqué : la journée d'un commercial, ou le résumé d'un point de vente. */
export function PanneauSelection({
  element,
  visites,
  journee,
  journeeEnChargement,
  onClose,
}: PanneauSelectionProps) {
  const t = useTranslations("carte.selection");

  return (
    <>
      <div className="flex items-center justify-between gap-3 border-b border-gray-200 px-3 py-3 dark:border-gray-800">
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>
          <ArrowLeftIcon data-flip-rtl />
          {t("retour")}
        </Button>
        <p className="pe-2 text-xs font-medium tracking-wide text-gray-500 uppercase dark:text-gray-400">
          {t(`types.${element.type}`)}
        </p>
      </div>

      <div className="custom-scrollbar grid flex-1 content-start gap-5 overflow-y-auto p-5">
        {element.type === "commercial" && (
          <JourneeCommercial
            commercial={element.commercial}
            fraicheur={element.fraicheur}
            journee={journee}
            enChargement={journeeEnChargement}
          />
        )}
        {element.type === "revendeur" && (
          <ResumeRevendeur
            revendeur={element.revendeur}
            visites={visites.filter((visite) => visite.revendeur_id === element.revendeur.id)}
          />
        )}
        {element.type === "entrepot" && (
          <div>
            <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">
              {element.entrepot.nom}
            </h3>
            <Link
              to={stockEntrepotPath(element.entrepot.id)}
              className="mt-2 inline-block text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400"
            >
              {t("entrepotStock")}
            </Link>
          </div>
        )}
      </div>
    </>
  );
}

function Details({ lignes }: { lignes: { label: string; value: string; alerte?: boolean }[] }) {
  return (
    <dl className="grid gap-3">
      {lignes.map(({ label, value, alerte }) => (
        <div key={label} className="flex items-baseline justify-between gap-4">
          <dt className="text-sm text-gray-500 dark:text-gray-400">{label}</dt>
          <dd
            className={
              alerte
                ? "text-end text-sm font-semibold text-red-600 dark:text-red-400"
                : "text-end text-sm font-medium text-gray-800 dark:text-white/90"
            }
          >
            {value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Pastille({ couleur, label }: { couleur: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
      <span className="size-2.5 rounded-full" style={{ background: couleur }} />
      {label}
    </span>
  );
}

/** Un commercial : où il en est, puis l'historique de sa journée en cours. */
function JourneeCommercial({
  commercial,
  fraicheur,
  journee,
  enChargement,
}: {
  commercial: CommercialCarte;
  fraicheur: Fraicheur;
  journee: JourneeDetaillee | null;
  enChargement: boolean;
}) {
  const t = useTranslations("carte.selection");
  const tEvenements = useTranslations("terrain.evenements");
  const position = commercial.position;
  const bilan = journee?.bilan;

  return (
    <>
      <div className="flex items-center gap-3">
        <CompteAvatar nom={commercial.nom_complet} size="lg" />
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-gray-800 dark:text-white/90">
            {commercial.nom_complet}
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {[commercial.code_agent, commercial.zone_nom].filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      <div className="grid gap-1">
        <Pastille
          couleur={COULEUR_FRAICHEUR[fraicheur]}
          label={
            fraicheur === "horsJournee" || !position
              ? t("horsJournee")
              : t("positionDepuis", { depuis: formatDepuis(position.capture_le) })
          }
        />
        {position && fraicheur !== "horsJournee" && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {t("dernierPointage", {
              evenement: tEvenements(position.evenement),
              heure: formatHeure(position.capture_le),
            })}
            {position.batterie_pct !== null && (
              <span
                className={cn(
                  position.batterie_pct < 20 && "font-semibold text-red-600 dark:text-red-400",
                )}
              >
                {" · "}
                {t("batterieValeur", { pct: position.batterie_pct })}
              </span>
            )}
          </p>
        )}
      </div>

      {enChargement ? (
        <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-16 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-40 rounded-xl bg-gray-200 dark:bg-gray-800" />
        </div>
      ) : !bilan || !journee ? (
        <p className="rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600 dark:bg-white/[0.03] dark:text-gray-400">
          {t("pasDeJournee")}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-2">
            {[
              {
                label: t("chiffres.visites"),
                value: formatNombre(bilan.nb_visites),
                detail: t("chiffres.confirmees", { count: bilan.visites_confirmees }),
              },
              {
                label: t("chiffres.ventes"),
                value: formatMontant(bilan.montant_commandes),
                detail: t("chiffres.commandes", { count: bilan.nb_commandes }),
              },
              { label: t("chiffres.encaisse"), value: formatMontant(bilan.montant_encaisse), detail: null },
              { label: t("chiffres.distance"), value: formatKm(bilan.km_parcourus), detail: null },
            ].map(({ label, value, detail }) => (
              <div key={label} className="rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-white/[0.03]">
                <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
                <dd className="text-sm font-semibold text-gray-800 tabular-nums dark:text-white/90">{value}</dd>
                {detail && <dd className="text-xs text-gray-500 dark:text-gray-400">{detail}</dd>}
              </div>
            ))}
          </dl>

          <section className="grid gap-4">
            <h4 className="text-sm font-medium text-gray-800 dark:text-white/90">
              {bilan.fin_le
                ? t("historiqueTermine", { debut: formatHeure(bilan.debut_le), fin: formatHeure(bilan.fin_le) })
                : t("historique", { debut: formatHeure(bilan.debut_le) })}
            </h4>
            <FilActivite activites={journee.activites} />
          </section>
        </>
      )}

      <Link
        to={commercialPath(commercial.id)}
        className="justify-self-start text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400"
      >
        {t("ficheComplete")}
      </Link>
    </>
  );
}

function ResumeRevendeur({ revendeur, visites }: { revendeur: RevendeurCarte; visites: Visite[] }) {
  const t = useTranslations("carte.selection");
  const tEtats = useTranslations("carte.etats");
  const tNiveaux = useTranslations("carte.niveaux");

  return (
    <>
      <div>
        <h3 className="text-base font-semibold text-gray-800 dark:text-white/90">{revendeur.nom}</h3>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {[revendeur.code, revendeur.zone_nom].filter(Boolean).join(" · ")}
        </p>
      </div>

      <Pastille couleur={COULEUR_ETAT[revendeur.etat]} label={tEtats(revendeur.etat)} />

      <Details
        lignes={[
          { label: t("gerant"), value: revendeur.nom_gerant ?? "—" },
          { label: t("telephone"), value: formatTelephone(revendeur.telephone) },
          { label: t("commercial"), value: revendeur.commercial_nom ?? t("aucunCommercial") },
          { label: t("niveau"), value: tNiveaux(revendeur.niveau) },
          { label: t("resteDu"), value: formatMontant(revendeur.total_du) },
          {
            label: t("enRetard"),
            value:
              revendeur.total_en_retard > 0
                ? t("retardDepuis", {
                    montant: formatMontant(revendeur.total_en_retard),
                    jours: revendeur.jours_retard_max,
                  })
                : formatMontant(0),
            alerte: revendeur.total_en_retard > 0,
          },
          {
            label: t("derniereCommande"),
            value: revendeur.derniere_commande_le
              ? formatDate(revendeur.derniere_commande_le)
              : t("jamais"),
          },
          {
            label: t("derniereVisite"),
            value: revendeur.derniere_visite_le
              ? formatDepuis(revendeur.derniere_visite_le)
              : t("jamais"),
          },
        ]}
      />

      {visites.length > 0 && (
        <div className="grid gap-3 border-t border-gray-200 pt-4 dark:border-gray-800">
          <p className="text-sm font-medium text-gray-800 dark:text-white/90">{t("visitesAujourdhui")}</p>
          <ul className="grid gap-3">
            {visites.map((visite) => (
              <li key={visite.id} className="grid gap-1.5">
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  {t("visitePar", {
                    agent: visite.agent_nom ?? "—",
                    heure: formatHeure(visite.arrivee_le),
                  })}
                </p>
                <PassageBadge confirme={visite.passage_confirme} raison={visite.raison_non_confirme} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <Link
        to={revendeurPath(revendeur.id)}
        className="justify-self-start text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400"
      >
        {t("ficheRevendeur")}
      </Link>
    </>
  );
}
