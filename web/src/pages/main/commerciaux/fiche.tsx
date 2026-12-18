import { CompteAvatar } from "@/components/shared/comptes/compte-avatar";
import { StatutBadge } from "@/components/shared/comptes/statut-badge";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { paths } from "@/config/paths";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, PencilIcon, TargetIcon } from "@/icons";
import { chargerFicheCommercial } from "@/lib/comptes";
import {
  formatDate,
  formatDepuis,
  formatHeure,
  formatTelephone,
} from "@/utils/format";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { CommercialDialogs } from "./commercial-dialogs";
import { CommercialMenu } from "./commercial-menu";
import {
  ongletsAVenir,
  type CommercialAction,
  type CommercialActionType,
  type OngletAVenir,
} from "./data";
import { FicheCommandes } from "./fiche-commandes";
import { FicheJournees } from "./fiche-journees";
import { FichePortefeuille } from "./fiche-portefeuille";
import { FicheResume } from "./fiche-resume";
import { FicheStock } from "./fiche-stock";
import { FicheTournees } from "./fiche-tournees";
import { FicheVisites } from "./fiche-visites";

// Dans l'ordre du cahier des charges (section 4.7).
const onglets = [
  "resume",
  "journees",
  "visites",
  "commandes",
  "paiements",
  "stock",
  "portefeuille",
  "tournees",
] as const;

export default function CommercialFichePage() {
  const t = useTranslations("commerciaux");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const tLangues = useTranslations("comptes.langues");
  const user = useCurrentUser();
  const isAdmin = user.role === "administrateur";
  const { id = "" } = useParams();
  const [params] = useSearchParams();
  const ongletInitial = onglets.find((o) => o === params.get("onglet")) ?? "resume";

  const { data, failed, loading, reload } = useRemoteData(
    chargerFicheCommercial,
    id,
  );

  // L'action reste en mémoire après la fermeture, le temps de l'animation.
  const [action, setAction] = useState<CommercialAction | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const found = data?.commercial ?? null;
  // La corbeille ne se consulte que par l'administrateur.
  const commercial = found && (found.deleted_at === null || isAdmin) ? found : null;
  const archived = commercial !== null && commercial.deleted_at !== null;

  const openDialog = (type: CommercialActionType) => {
    if (!commercial) return;
    setAction({ type, commercial });
    setDialogOpen(true);
  };

  const details = commercial
    ? [
        {
          label: t("fiche.phone"),
          value: commercial.telephone
            ? formatTelephone(commercial.telephone)
            : "—",
        },
        {
          label: t("fiche.zone"),
          value: commercial.zone_nom
            ? [commercial.zone_nom, commercial.region_nom]
                .filter((nom, index, noms) => nom && noms.indexOf(nom) === index)
                .join(" · ")
            : t("noZone"),
        },
        {
          label: t("fiche.supervisor"),
          value: commercial.superviseur_nom ?? t("noSupervisor"),
        },
        { label: t("fiche.language"), value: tLangues(commercial.langue) },
        {
          label: t("columns.day"),
          value:
            commercial.journee_en_cours && commercial.journee_debut_le
              ? t("day.running", {
                  time: formatHeure(commercial.journee_debut_le),
                })
              : t("day.notStarted"),
        },
        {
          label: t("fiche.lastActivity"),
          value: commercial.derniere_activite
            ? formatDepuis(commercial.derniere_activite)
            : t("never"),
        },
        {
          label: t("fiche.createdAt"),
          value: formatDate(commercial.created_at),
        },
      ]
    : [];

  return (
    <>
      <PageMeta
        title={commercial?.nom_complet ?? t("title")}
        description={tPages("commerciaux")}
      />
      <PageBreadcrumb pageTitle={t("title")} />

      <Link
        to={paths.commerciaux}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-brand-500 dark:text-gray-400 dark:hover:text-brand-400"
      >
        <ArrowLeftIcon data-flip-rtl className="size-4" />
        {t("fiche.back")}
      </Link>

      {loading ? (
        <div className="grid gap-6" aria-busy="true">
          <Skeleton className="h-44 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed ? (
        <LoadFailure onRetry={reload} />
      ) : !data || !commercial ? (
        <Card className="items-center py-12 text-center">
          <p className="text-base text-gray-700 dark:text-gray-300">
            {t("fiche.notFound")}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-4">
                <CompteAvatar
                  nom={commercial.nom_complet}
                  photoUrl={commercial.photo_url}
                  size="xl"
                  muted={!commercial.actif || archived}
                />
                <div className="grid gap-1.5">
                  <h3 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">
                    {commercial.nom_complet}
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {commercial.code_agent && (
                      <span className="text-sm text-gray-500 dark:text-gray-400">
                        {t("fiche.code")} {commercial.code_agent}
                      </span>
                    )}
                    <StatutBadge
                      actif={commercial.actif}
                      deletedAt={commercial.deleted_at}
                      motDePasseProvisoire={commercial.mot_de_passe_provisoire}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {!archived && (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => openDialog("edit")}
                    >
                      <PencilIcon />
                      {tCommon("edit")}
                    </Button>
                    <Button type="button" onClick={() => openDialog("objectifs")}>
                      <TargetIcon />
                      {t("fiche.objectives.set")}
                    </Button>
                  </>
                )}
                <CommercialMenu
                  commercial={commercial}
                  isAdmin={isAdmin}
                  onAction={openDialog}
                />
              </div>
            </div>

            <dl className="grid gap-x-6 gap-y-4 border-t border-gray-200 pt-5 sm:grid-cols-2 xl:grid-cols-4 dark:border-gray-800">
              {details.map(({ label, value }) => (
                <div key={label}>
                  <dt className="text-xs text-gray-500 dark:text-gray-400">
                    {label}
                  </dt>
                  <dd className="mt-1 text-sm font-medium text-gray-800 dark:text-white/90">
                    {value}
                  </dd>
                </div>
              ))}
            </dl>
          </Card>

          <Tabs defaultValue={ongletInitial} className="gap-6">
            <div className="max-w-full overflow-x-auto">
              <TabsList variant="line" className="min-w-max">
                {onglets.map((onglet) => (
                  <TabsTrigger key={onglet} value={onglet}>
                    {t(`fiche.tabs.${onglet}`)}
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>

            <TabsContent value="resume">
              <FicheResume
                commercial={commercial}
                onObjectifs={
                  archived ? undefined : () => openDialog("objectifs")
                }
              />
            </TabsContent>

            <TabsContent value="journees">
              <FicheJournees agentId={commercial.id} />
            </TabsContent>

            <TabsContent value="visites">
              <FicheVisites agentId={commercial.id} />
            </TabsContent>

            <TabsContent value="commandes">
              <FicheCommandes agentId={commercial.id} />
            </TabsContent>

            <TabsContent value="stock">
              <FicheStock agentId={commercial.id} />
            </TabsContent>

            <TabsContent value="tournees">
              <FicheTournees agentId={commercial.id} />
            </TabsContent>

            <TabsContent value="portefeuille">
              <FichePortefeuille
                portefeuille={data.portefeuille}
                onReattribuer={
                  archived ? undefined : () => openDialog("reattribuer")
                }
              />
            </TabsContent>

            {Object.values(ongletsAVenir).map((onglet) => (
              <TabsContent key={onglet.key} value={onglet.key}>
                <OngletAVenirCard onglet={onglet} />
              </TabsContent>
            ))}
          </Tabs>

          <CommercialDialogs
            action={action}
            open={dialogOpen}
            onOpenChange={setDialogOpen}
            commerciaux={data.commerciaux}
            zones={data.zones}
            responsables={data.responsables}
            onChanged={reload}
          />
        </div>
      )}
    </>
  );
}

/** Onglet dont le contenu arrive avec un module suivant : on dit lequel et ce qu'il montrera. */
function OngletAVenirCard({ onglet }: { onglet: OngletAVenir }) {
  const t = useTranslations("commerciaux.fiche");
  const tSoon = useTranslations("comingSoon");
  const Icon = onglet.icon;

  return (
    <Card className="items-center py-12 text-center sm:py-16">
      <span className="flex size-16 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">
        <Icon className="size-8" />
      </span>
      <Badge variant="light" color="warning">
        {tSoon("badge")}
      </Badge>
      <p className="max-w-xl text-base text-gray-700 dark:text-gray-300">
        {t(`soonDetails.${onglet.key}`)}
      </p>
      <p className="text-sm text-gray-500 dark:text-gray-400">
        {t("soon", { module: onglet.module })}
      </p>
    </Card>
  );
}
