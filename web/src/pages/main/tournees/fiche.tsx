import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { PassageBadge } from "@/components/shared/terrain/passage-badge";
import { StatutArretBadge, StatutLivraisonBadge, StatutTourneeBadge } from "@/components/shared/tournees/badges";
import { CarteTournee } from "@/components/shared/tournees/carte-tournee";
import { LivraisonPanneau } from "@/components/shared/tournees/livraison-panneau";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { commandePath, commercialPath, paths, revendeurPath, tourneeModifierPath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, CheckCircleIcon, PencilIcon, TruckDeliveryIcon } from "@/icons";
import { annulerTournee, chargerTournee, chargerVehicule } from "@/lib/tournees";
import { cn } from "@/utils";
import { formatHeure, formatJour, formatMontant } from "@/utils/format";
import { useState } from "react";
import { Link, useParams } from "react-router";

export default function TourneeFichePage() {
  const t = useTranslations("tournees.fiche");
  const tRoot = useTranslations("tournees");
  const tObjets = useTranslations("terrain.objets");
  const tMotifs = useTranslations("terrain.motifs");
  const tCommon = useTranslations("common");
  const { id = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerTournee, id);
  const [livraison, setLivraison] = useState<string | null>(null);
  const [action, setAction] = useState<"charger" | "annuler" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (loading) {
    return (
      <div aria-busy="true">
        <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
        <span className="sr-only">{tCommon("loading")}</span>
      </div>
    );
  }
  if (failed) return <LoadFailure onRetry={reload} />;
  if (!data) {
    return (
      <Card className="items-center py-12 text-center">
        <p className="text-base text-gray-700 dark:text-gray-300">{t("introuvable")}</p>
      </Card>
    );
  }

  const { tournee, arrets, livraisons, entrepot } = data;
  const titre = t("titre", { jour: formatJour(tournee.jour), nom: tournee.agent_nom });
  const ouverte = tournee.statut === "planifiee" || tournee.statut === "en_cours";
  const points = arrets.flatMap((a) =>
    a.latitude !== null && a.longitude !== null
      ? [{ numero: a.ordre, statut: a.statut, latitude: a.latitude, longitude: a.longitude, titre: `${a.ordre}. ${a.revendeur_nom}` }]
      : [],
  );
  const depart =
    entrepot && entrepot.latitude !== null && entrepot.longitude !== null
      ? { latitude: entrepot.latitude, longitude: entrepot.longitude, titre: entrepot.nom }
      : null;

  return (
    <>
      <PageMeta title={titre} />
      <PageBreadcrumb pageTitle={tRoot("title")} />
      <Link
        to={paths.tournees}
        className="mb-4 inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-brand-500 dark:text-gray-400"
      >
        <ArrowLeftIcon data-flip-rtl className="size-4" />
        {t("retour")}
      </Link>

      <div className="grid gap-6">
        <Card>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="flex flex-wrap items-center gap-2 text-xl font-semibold text-gray-800 dark:text-white/90">
                {tournee.nom ?? titre}
                <StatutTourneeBadge statut={tournee.statut} />
              </h1>
              <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                {formatJour(tournee.jour)} ·{" "}
                <Link to={commercialPath(tournee.agent_id)} className="hover:text-brand-500">
                  {tournee.agent_nom}
                </Link>
                {tournee.entrepot_nom && ` · ${t("depart", { entrepot: tournee.entrepot_nom })}`}
                {tournee.vehicule && ` · ${tournee.vehicule}`}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {tournee.statut === "planifiee" && (
                <Button variant="outline" nativeButton={false} render={<Link to={tourneeModifierPath(tournee.id)} />}>
                  <PencilIcon />
                  {t("modifier")}
                </Button>
              )}
              {ouverte && tournee.a_charger > 0 && (
                <Button type="button" onClick={() => setAction("charger")}>
                  <TruckDeliveryIcon />
                  {t("charger")}
                </Button>
              )}
              {ouverte && (
                <Button type="button" variant="outline" onClick={() => setAction("annuler")}>
                  {t("annuler")}
                </Button>
              )}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { label: t("chiffres.arrets"), valeur: t("chiffres.surTotal", { n: tournee.faits, total: tournee.nb_arrets }) },
              { label: t("chiffres.sautes"), valeur: String(tournee.sautes), alerte: tournee.sautes > 0 },
              { label: t("chiffres.livrees"), valeur: t("chiffres.surTotal", { n: tournee.livrees, total: tournee.nb_livraisons }) },
              { label: t("chiffres.echouees"), valeur: String(tournee.echouees), alerte: tournee.echouees > 0 },
            ].map((c) => (
              <div key={c.label} className="rounded-xl bg-gray-50 px-4 py-3 dark:bg-white/[0.03]">
                <dt className="text-xs text-gray-500 dark:text-gray-400">{c.label}</dt>
                <dd className={cn("mt-1 text-lg font-semibold tabular-nums", c.alerte ? "text-amber-600 dark:text-amber-400" : "text-gray-800 dark:text-white/90")}>
                  {c.valeur}
                </dd>
              </div>
            ))}
          </dl>
          {ouverte && tournee.a_charger > 0 && (
            <p className="text-sm text-amber-700 dark:text-amber-400">{t("aChargerAide", { nombre: tournee.a_charger })}</p>
          )}
          {message && (
            <Alert variant="success">
              <CheckCircleIcon />
              <AlertDescription className="text-gray-700 dark:text-gray-300">{message}</AlertDescription>
            </Alert>
          )}
        </Card>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_420px]">
          <Card className="gap-0 p-0 sm:p-0">
            <div className="border-b border-gray-200 p-5 dark:border-gray-800">
              <CardTitle className="mb-0">{t("arrets")}</CardTitle>
            </div>
            <ol className="divide-y divide-gray-200 dark:divide-gray-800">
              {arrets.map((a) => {
                const liv = livraisons.find((l) => l.id === a.livraison_id) ?? null;
                return (
                  <li key={a.id} className="flex gap-4 px-5 py-4">
                    <span
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white",
                        a.statut === "fait" ? "bg-green-500" : a.statut === "saute" ? "bg-amber-500" : "bg-brand-500",
                      )}
                    >
                      {a.ordre}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={revendeurPath(a.revendeur_id)} className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                          {a.revendeur_nom}
                        </Link>
                        <span className="text-sm text-gray-500 dark:text-gray-400">· {tObjets(a.objet)}</span>
                        <StatutArretBadge statut={a.statut} />
                      </div>
                      <p className="text-sm text-gray-500 dark:text-gray-400">{[a.zone_nom, a.revendeur_adresse].filter(Boolean).join(" · ") || "—"}</p>
                      {a.statut === "fait" && a.visite_arrivee_le && (
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                          {t("arrive", { heure: formatHeure(a.visite_arrivee_le) })}
                          {a.passage_confirme !== null && <PassageBadge confirme={a.passage_confirme} raison={null} />}
                        </p>
                      )}
                      {a.statut === "saute" && (
                        <p className="mt-1 text-sm text-amber-700 dark:text-amber-400">
                          {t("saute", { motif: a.motif_saut ? tMotifs(a.motif_saut) : "—", heure: a.fait_le ? formatHeure(a.fait_le) : "—" })}
                          {a.note && ` — ${a.note}`}
                        </p>
                      )}
                      {a.commande_id && a.commande_numero && (
                        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                          <Link to={commandePath(a.commande_id)} className="text-brand-500 hover:text-brand-600">
                            {a.commande_numero}
                          </Link>
                          {a.commande_montant !== null && <span className="text-gray-500 dark:text-gray-400">{formatMontant(a.commande_montant)}</span>}
                          {liv && (
                            <button type="button" onClick={() => setLivraison(liv.id)} className="inline-flex items-center gap-1.5">
                              <StatutLivraisonBadge statut={liv.statut} />
                              <span className="text-xs text-brand-500 hover:text-brand-600">{t("voirLivraison")}</span>
                            </button>
                          )}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>

          <Card className="gap-3 self-start p-3 sm:p-3 xl:sticky xl:top-24">
            {points.length === 0 ? (
              <p className="p-6 text-center text-sm text-gray-500 dark:text-gray-400">{t("sansPosition")}</p>
            ) : (
              <CarteTournee arrets={points} depart={depart} className="h-96" />
            )}
            <p className="px-2 pb-1 text-xs text-gray-500 dark:text-gray-400">{t("legendeCarte")}</p>
          </Card>
        </div>
      </div>

      <LivraisonPanneau livraisonId={livraison} onClose={() => setLivraison(null)} onChanged={reload} />
      <ConfirmDialog
        open={action === "charger"}
        onOpenChange={(open) => !open && setAction(null)}
        title={t("chargerConfirmer.titre")}
        description={t("chargerConfirmer.description", {
          entrepot: tournee.entrepot_nom ?? "—",
          nom: tournee.agent_nom,
          nombre: tournee.a_charger,
        })}
        confirmLabel={t("charger")}
        onConfirm={async () => {
          const resultat = await chargerVehicule(tournee.id);
          if (resultat.echec) return resultat.echec.message;
          setMessage(t("chargerFait", { nombre: resultat.nombre }));
          reload();
          return null;
        }}
      />
      <ConfirmDialog
        open={action === "annuler"}
        onOpenChange={(open) => !open && setAction(null)}
        title={t("annulerConfirmer.titre")}
        description={t("annulerConfirmer.description")}
        confirmLabel={t("annuler")}
        destructive
        onConfirm={async () => {
          const echec = await annulerTournee(tournee.id);
          if (echec) return echec.message;
          reload();
          return null;
        }}
      />
    </>
  );
}
