import { textePeriode, texteAvantage, texteConditions } from "@/components/shared/catalogue/promotion-texte";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { paths } from "@/config/paths";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, PencilIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { chargerFicheProduit, supprimerPalier, type Palier } from "@/lib/catalogue";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatDate, formatMontant, formatNombre, uniteAccordee } from "@/utils/format";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { CoutDialog } from "./cout-dialog";
import type { ProduitAction, ProduitActionType } from "./data";
import { PalierDialog } from "./palier-dialog";
import { ProduitDialogs } from "./produit-dialogs";
import { ProduitMenu } from "./produit-menu";
import { Simulateur } from "./simulateur";

const couleursMoment = { en_cours: "success", a_venir: "info", terminee: "light", arretee: "dark" } as const;

export default function ProduitFichePage() {
  const t = useTranslations("catalogue");
  const tFiche = useTranslations("catalogue.fiche");
  const tTextes = useTranslations("promotions.textes");
  const tMoments = useTranslations("promotions.moments");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const isAdmin = user.role === "administrateur";
  const { id = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerFicheProduit, id);

  const [action, setAction] = useState<ProduitAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [palier, setPalier] = useState<Palier | null>(null);
  const [palierOpen, setPalierOpen] = useState(false);
  const [palierASupprimer, setPalierASupprimer] = useState<Palier | null>(null);
  const [suppressionOpen, setSuppressionOpen] = useState(false);
  const [coutOpen, setCoutOpen] = useState(false);
  // La date du jour au Niger : début proposé pour un palier ou un coût.
  const [aujourdhui] = useState(aujourdhuiNiamey);

  const trouve = data?.produit ?? null;
  const produit = trouve && (trouve.deleted_at === null || isAdmin) ? trouve : null;
  const archive = produit !== null && produit.deleted_at !== null;

  const openDialog = (type: ProduitActionType) => {
    if (!produit) return;
    setAction({ type, produit });
    setDialogOpen(true);
  };

  return (
    <>
      <PageMeta title={produit?.nom ?? t("title")} description={tPages("catalogue")} />
      <PageBreadcrumb pageTitle={t("title")} />
      <Link
        to={paths.catalogue}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-brand-500 dark:text-gray-400 dark:hover:text-brand-400"
      >
        <ArrowLeftIcon data-flip-rtl className="size-4" />
        {tFiche("retour")}
      </Link>

      {loading ? (
        <div className="grid gap-6" aria-busy="true">
          <Skeleton className="h-36 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed ? (
        <LoadFailure onRetry={reload} />
      ) : !data || !produit ? (
        <Card className="items-center py-12 text-center">
          <p className="text-base text-gray-700 dark:text-gray-300">{tFiche("introuvable")}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="grid gap-1.5">
                <h3 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">{produit.nom}</h3>
                <div className="flex flex-wrap items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
                  <span>
                    {[produit.code, produit.categorie_nom, [produit.unite, produit.conditionnement].filter(Boolean).join(" ")]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  <Badge size="sm" color={archive ? "light" : produit.actif ? "success" : "dark"}>
                    {archive ? t("statuts.corbeille") : produit.actif ? t("statuts.actif") : t("statuts.desactive")}
                  </Badge>
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {produit.traductions.ha || produit.traductions.dje
                    ? tFiche("traductions", {
                        ha: produit.traductions.ha ?? "—",
                        dje: produit.traductions.dje ?? "—",
                      })
                    : tFiche("sansTraduction")}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {!archive && (
                  <Button type="button" variant="outline" onClick={() => openDialog("edit")}>
                    <PencilIcon />
                    {tCommon("edit")}
                  </Button>
                )}
                <ProduitMenu produit={produit} isAdmin={isAdmin} showView={false} onAction={openDialog} />
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
            <div className="grid content-start gap-6">
              <Card>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="mb-0">{tFiche("prix.title")}</CardTitle>
                    <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{tFiche("prix.aide")}</p>
                  </div>
                  <p className="text-end">
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{tFiche("prix.base")}</span>
                    <span className="text-xl font-semibold text-gray-800 tabular-nums dark:text-white/90">
                      {formatMontant(produit.prix_base)}
                    </span>
                    <span className="text-sm text-gray-500 dark:text-gray-400"> / {produit.unite}</span>
                  </p>
                </div>

                {data.paliers.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400">{tFiche("prix.aucunPalier")}</p>
                ) : (
                  <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
                    {data.paliers.map((p) => {
                      const termine = p.date_fin !== null && p.date_fin < aujourdhui;
                      return (
                        <li key={p.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", termine && "opacity-60")}>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                              {tFiche("prix.palier", {
                                quantite: formatNombre(p.quantite_min),
                                unite: uniteAccordee(produit.unite, p.quantite_min),
                                prix: formatMontant(p.prix_unitaire),
                              })}
                            </p>
                            <p className="text-xs text-gray-500 dark:text-gray-400">
                              {[
                                p.niveau ? tFiche("prix.niveau", { niveau: tTextes(`niveaux.${p.niveau}`) }) : tFiche("prix.tousNiveaux"),
                                p.date_fin
                                  ? tFiche("prix.du", { debut: formatDate(p.date_debut), fin: formatDate(p.date_fin) })
                                  : tFiche("prix.depuis", { debut: formatDate(p.date_debut) }),
                              ].join(" · ")}
                            </p>
                          </div>
                          {!archive && (
                            <div className="flex gap-2">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={tFiche("prix.modifier")}
                                onClick={() => {
                                  setPalier(p);
                                  setPalierOpen(true);
                                }}
                              >
                                <PencilIcon />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={tFiche("prix.supprimer")}
                                onClick={() => {
                                  setPalierASupprimer(p);
                                  setSuppressionOpen(true);
                                }}
                              >
                                <TrashBinIcon />
                              </Button>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {!archive && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="justify-self-start"
                    onClick={() => {
                      setPalier(null);
                      setPalierOpen(true);
                    }}
                  >
                    <PlusIcon />
                    {tFiche("prix.ajouter")}
                  </Button>
                )}
              </Card>

              <Card>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <CardTitle className="mb-0">{tFiche("promotions.title")}</CardTitle>
                  <Link to={paths.promotions} className="text-sm font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400">
                    {tFiche("promotions.gerer")}
                  </Link>
                </div>
                {data.promotions.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400">{tFiche("promotions.aucune")}</p>
                ) : (
                  <ul className="grid gap-3">
                    {data.promotions.map((promo) => (
                      <li key={promo.id} className="grid gap-1 rounded-xl border border-gray-200 px-4 py-3 dark:border-gray-800">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                            {promo.nom} · {texteAvantage(promo, tTextes)}
                          </p>
                          <Badge size="sm" color={couleursMoment[promo.moment]}>
                            {tMoments(promo.moment)}
                          </Badge>
                        </div>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                          {[texteConditions(promo, tTextes), textePeriode(promo, tTextes)].join(" · ")}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <div className="grid content-start gap-6">
              <Simulateur produit={produit} zones={data.zones} />

              <Card>
                <CardTitle className="mb-0">{tFiche("cout.title")}</CardTitle>
                {produit.cout_actuel === null ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400">{tFiche("cout.aucun")}</p>
                ) : (
                  <dl className="grid grid-cols-2 gap-3">
                    <div className="rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-white/[0.03]">
                      <dt className="text-xs text-gray-500 dark:text-gray-400">{tFiche("cout.actuel")}</dt>
                      <dd className="text-sm font-semibold text-gray-800 tabular-nums dark:text-white/90">
                        {formatMontant(produit.cout_actuel)}
                      </dd>
                    </div>
                    <div className="rounded-xl bg-gray-50 px-3 py-2.5 dark:bg-white/[0.03]">
                      <dt className="text-xs text-gray-500 dark:text-gray-400">{tFiche("cout.marge")}</dt>
                      <dd className="text-sm font-semibold text-gray-800 tabular-nums dark:text-white/90">
                        {`${formatNombre(produit.marge_pct ?? 0)} %`} · {formatMontant(produit.marge ?? 0)}
                      </dd>
                    </div>
                  </dl>
                )}
                {data.couts.length > 0 && (
                  <ul className="grid gap-1.5 text-sm">
                    {data.couts.map((cout) => (
                      <li key={cout.id} className="flex justify-between gap-3 text-gray-600 dark:text-gray-400">
                        <span>{tFiche("cout.depuis", { date: formatDate(cout.date_debut) })}</span>
                        <span className="tabular-nums">{formatMontant(cout.cout_unitaire)}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {isAdmin && !archive ? (
                  <Button type="button" variant="outline" size="sm" className="justify-self-start" onClick={() => setCoutOpen(true)}>
                    <PlusIcon />
                    {tFiche("cout.nouveau")}
                  </Button>
                ) : (
                  <p className="text-xs text-gray-500 dark:text-gray-400">{tFiche("cout.reserve")}</p>
                )}
              </Card>
            </div>
          </div>

          <ProduitDialogs
            action={action}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            produits={[produit]}
            categories={data.categories}
            onChanged={reload}
          />
          <PalierDialog
            open={palierOpen}
            onOpenChange={setPalierOpen}
            produit={produit}
            palier={palier}
            aujourdhui={aujourdhui}
            onSaved={reload}
          />
          <CoutDialog open={coutOpen} onOpenChange={setCoutOpen} produit={produit} aujourdhui={aujourdhui} onSaved={reload} />
          <ConfirmDialog
            open={suppressionOpen}
            onOpenChange={setSuppressionOpen}
            title={tFiche("prix.supprimerTitre")}
            description={
              palierASupprimer
                ? tFiche("prix.palier", {
                    quantite: formatNombre(palierASupprimer.quantite_min),
                    unite: uniteAccordee(produit.unite, palierASupprimer.quantite_min),
                    prix: formatMontant(palierASupprimer.prix_unitaire),
                  })
                : ""
            }
            confirmLabel={tFiche("prix.supprimer")}
            destructive
            onConfirm={async () => {
              if (!palierASupprimer) return null;
              const echec = await supprimerPalier(palierASupprimer.id);
              if (echec) return echec.cle === "regle" ? echec.message : t(`echecs.${echec.cle}`);
              reload();
              return null;
            }}
          />
        </div>
      )}
    </>
  );
}
