import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { commercialPath, paths } from "@/config/paths";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, PencilIcon } from "@/icons";
import { chargerFicheRevendeur } from "@/lib/revendeurs";
import { formatDate, formatTelephone } from "@/utils/format";
import { useState, type ReactNode } from "react";
import { Link, useParams } from "react-router";
import type { RevendeurAction, RevendeurActionType } from "./data";
import { EtatBadge, NiveauBadge } from "./etat-badge";
import { FicheCommandes } from "./fiche-commandes";
import { FichePaiements } from "./fiche-paiements";
import { FicheRelances } from "./fiche-relances";
import { FicheResume } from "./fiche-resume";
import { FicheStock } from "./fiche-stock";
import { FicheVisites } from "./fiche-visites";
import { RevendeurDialogs } from "./revendeur-dialogs";
import { RevendeurMenu } from "./revendeur-menu";

export default function RevendeurFichePage() {
  const t = useTranslations("revendeurs");
  const tFiche = useTranslations("revendeurs.fiche");
  const tTypes = useTranslations("revendeurs.form.types");
  const tLangues = useTranslations("comptes.langues");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const user = useCurrentUser();
  const isAdmin = user.role === "administrateur";
  const { id = "" } = useParams();

  const { data, failed, loading, reload } = useRemoteData(chargerFicheRevendeur, id);

  // L'action reste en mémoire après la fermeture, le temps de l'animation.
  const [action, setAction] = useState<RevendeurAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const trouve = data?.revendeur ?? null;
  // La corbeille ne se consulte que par l'administrateur.
  const revendeur = trouve && (trouve.deleted_at === null || isAdmin) ? trouve : null;
  const archive = revendeur?.deleted_at !== null && revendeur !== null;

  const openDialog = (type: RevendeurActionType) => {
    if (!revendeur) return;
    setAction({ type, revendeur });
    setDialogOpen(true);
  };

  const details: { label: string; value: ReactNode }[] = revendeur
    ? [
        { label: tFiche("gerant"), value: revendeur.nom_gerant ?? "—" },
        {
          label: tFiche("telephone"),
          value: [revendeur.telephone, revendeur.telephone_2]
            .filter((tel): tel is string => Boolean(tel))
            .map(formatTelephone)
            .join(" · "),
        },
        {
          label: tFiche("zone"),
          value: revendeur.zone_nom
            ? [revendeur.zone_nom, revendeur.region_nom]
                .filter((nom, index, noms) => nom && noms.indexOf(nom) === index)
                .join(" · ")
            : t("sansZone"),
        },
        {
          label: tFiche("commercial"),
          value:
            revendeur.commercial_id && revendeur.commercial_nom ? (
              <Link
                to={commercialPath(revendeur.commercial_id)}
                className="text-brand-500 hover:text-brand-600 dark:text-brand-400"
              >
                {revendeur.commercial_nom}
              </Link>
            ) : (
              t("sansCommercial")
            ),
        },
        { label: tFiche("adresse"), value: revendeur.adresse ?? "—" },
        { label: tFiche("langue"), value: tLangues(revendeur.langue) },
        {
          label: tFiche("creeLe"),
          value: revendeur.cree_par_nom
            ? tFiche("creePar", { date: formatDate(revendeur.created_at), nom: revendeur.cree_par_nom })
            : formatDate(revendeur.created_at),
        },
        ...(revendeur.notes ? [{ label: tFiche("notes"), value: revendeur.notes }] : []),
      ]
    : [];

  return (
    <>
      <PageMeta title={revendeur?.nom ?? t("title")} description={tPages("revendeurs")} />
      <PageBreadcrumb pageTitle={t("title")} />

      <Link
        to={paths.revendeurs}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-brand-500 dark:text-gray-400 dark:hover:text-brand-400"
      >
        <ArrowLeftIcon data-flip-rtl className="size-4" />
        {tFiche("retour")}
      </Link>

      {loading ? (
        <div className="grid gap-6" aria-busy="true">
          <Skeleton className="h-44 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed ? (
        <LoadFailure onRetry={reload} />
      ) : !data || !revendeur ? (
        <Card className="items-center py-12 text-center">
          <p className="text-base text-gray-700 dark:text-gray-300">{tFiche("introuvable")}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="grid gap-1.5">
                <h3 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">{revendeur.nom}</h3>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {revendeur.code} · {tTypes(revendeur.type_pdv)}
                  </span>
                  <NiveauBadge niveau={revendeur.niveau} />
                  <EtatBadge revendeur={revendeur} />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!archive && (
                  <Button type="button" variant="outline" onClick={() => openDialog("edit")}>
                    <PencilIcon />
                    {tCommon("edit")}
                  </Button>
                )}
                <RevendeurMenu revendeur={revendeur} isAdmin={isAdmin} showView={false} onAction={openDialog} />
              </div>
            </div>

            <dl className="grid gap-x-6 gap-y-4 border-t border-gray-200 pt-5 sm:grid-cols-2 xl:grid-cols-4 dark:border-gray-800">
              {details.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
                  <dd className="mt-1 text-sm font-medium text-gray-800 dark:text-white/90">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          <Tabs defaultValue="resume" className="gap-6">
            <div className="max-w-full overflow-x-auto">
              <TabsList variant="line" className="min-w-max">
                <TabsTrigger value="resume">{tFiche("onglets.resume")}</TabsTrigger>
                <TabsTrigger value="visites">{tFiche("onglets.visites")}</TabsTrigger>
                <TabsTrigger value="commandes">{tFiche("onglets.commandes")}</TabsTrigger>
                <TabsTrigger value="paiements">{tFiche("onglets.paiements")}</TabsTrigger>
                <TabsTrigger value="relances">{tFiche("onglets.relances")}</TabsTrigger>
                <TabsTrigger value="stock">{tFiche("onglets.stock")}</TabsTrigger>
              </TabsList>
            </div>
            <TabsContent value="resume">
              <FicheResume
                revendeur={revendeur}
                echeances={data.echeances}
                onPosition={archive ? undefined : () => openDialog("position")}
              />
            </TabsContent>
            <TabsContent value="visites">
              <FicheVisites revendeurId={revendeur.id} />
            </TabsContent>
            <TabsContent value="commandes">
              <FicheCommandes revendeurId={revendeur.id} />
            </TabsContent>
            <TabsContent value="paiements">
              <FichePaiements revendeur={revendeur} onChanged={reload} />
            </TabsContent>
            <TabsContent value="relances">
              <FicheRelances revendeurId={revendeur.id} />
            </TabsContent>
            <TabsContent value="stock">
              <FicheStock revendeurId={revendeur.id} />
            </TabsContent>
          </Tabs>

          <RevendeurDialogs
            action={action}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            revendeurs={[revendeur]}
            zones={data.zones}
            commerciaux={data.commerciaux}
            onChanged={reload}
          />
        </div>
      )}
    </>
  );
}
