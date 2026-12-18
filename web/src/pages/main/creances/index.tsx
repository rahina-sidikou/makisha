import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { RelanceDialog, type CibleRelance } from "@/components/shared/paiements/relance-dialog";
import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { commandePath, revendeurPath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { DownloadIcon } from "@/icons";
import { chargerCreances, type Creance, type EcheanceDue } from "@/lib/paiements";
import { cn } from "@/utils";
import { exportCsv } from "@/utils/export-csv";
import { formatDate, formatMontant } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";
import { Link } from "react-router";

const TOUS = "tous";

/** Ancienneté des sommes dues (cahier, 3.9) : à échoir, puis par tranche de retard. */
type Tranche = "tout" | "aEchoir" | "r30" | "r60" | "r90" | "plus";
const TRANCHES: readonly Tranche[] = ["tout", "aEchoir", "r30", "r60", "r90", "plus"];

const montantTranche = (c: Creance, tranche: Tranche) =>
  ({
    tout: c.total_du,
    aEchoir: c.a_echoir,
    r30: c.retard_30,
    r60: c.retard_60,
    r90: c.retard_90,
    plus: c.retard_plus,
  })[tranche];

const dansTranche = (jours: number, tranche: Tranche) =>
  tranche === "tout" ||
  (tranche === "aEchoir" && jours === 0) ||
  (tranche === "r30" && jours >= 1 && jours <= 30) ||
  (tranche === "r60" && jours >= 31 && jours <= 60) ||
  (tranche === "r90" && jours >= 61 && jours <= 90) ||
  (tranche === "plus" && jours > 90);

export default function CreancesPage() {
  const t = useTranslations("creances");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerCreances, null);
  const [onglet, setOnglet] = useState<"revendeurs" | "echeancier">("revendeurs");
  const [tranche, setTranche] = useState<Tranche>("tout");
  const [search, setSearch] = useState("");
  const [commercial, setCommercial] = useState(TOUS);
  const [page, setPage] = useState(1);
  const [cible, setCible] = useState<CibleRelance | null>(null);

  const changer = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(1);
  };

  const creances = (data?.creances ?? []).filter(
    (c) =>
      matchesSearch(search, [c.revendeur_nom, c.revendeur_code], c.revendeur_telephone) &&
      (commercial === TOUS || c.commercial_id === commercial),
  );
  const retenus = new Set(creances.map((c) => c.revendeur_id));
  const echeances = (data?.echeancier ?? []).filter((e) => retenus.has(e.revendeur_id));
  const lignesRevendeurs = creances.filter((c) => montantTranche(c, tranche) > 0);
  const lignesEcheances = echeances.filter((e) => dansTranche(e.jours_retard, tranche));
  const total = onglet === "revendeurs" ? lignesRevendeurs.length : lignesEcheances.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const tranchePage = <T,>(lignes: T[]) => lignes.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const commerciaux = [
    ...new Map(
      (data?.creances ?? []).filter((c) => c.commercial_id && c.commercial_nom).map((c) => [c.commercial_id as string, c.commercial_nom as string]),
    ),
  ].sort((a, b) => a[1].localeCompare(b[1]));

  // On relance pour la commande la plus en retard, sinon on rappelle la prochaine échéance.
  const relancer = (revendeurId: string, commandeId?: string) => {
    const siennes = (data?.echeancier ?? []).filter((e) => e.revendeur_id === revendeurId);
    const choisie: EcheanceDue | undefined = commandeId
      ? siennes.find((e) => e.commande_id === commandeId)
      : [...siennes].sort((a, b) => b.jours_retard - a.jours_retard || a.date_echeance.localeCompare(b.date_echeance))[0];
    if (!choisie) return;
    setCible({
      revendeurId,
      revendeurNom: choisie.revendeur_nom,
      telephone: choisie.revendeur_telephone,
      commandeId: choisie.commande_id,
      commandeNumero: choisie.numero,
      avant: choisie.jours_retard === 0,
    });
  };

  const exporter = () =>
    exportCsv(
      t("csv.fichier"),
      [t("csv.revendeur"), t("csv.code"), t("csv.zone"), t("csv.commercial"), t("csv.total"), t("csv.aEchoir"),
        t("csv.r30"), t("csv.r60"), t("csv.r90"), t("csv.plus"), t("csv.joursMax"), t("csv.derniereRelance")],
      lignesRevendeurs.map((c) => [
        c.revendeur_nom,
        c.revendeur_code,
        c.zone_nom,
        c.commercial_nom,
        c.total_du,
        c.a_echoir,
        c.retard_30,
        c.retard_60,
        c.retard_90,
        c.retard_plus,
        c.jours_retard_max,
        c.derniere_relance_le ? formatDate(c.derniere_relance_le) : null,
      ]),
    );

  return (
    <>
      <PageMeta title={t("title")} description={tPages("creances")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6" role="group" aria-label={t("tranches.label")}>
            {TRANCHES.map((cle) => {
              const montant = creances.reduce((somme, c) => somme + montantTranche(c, cle), 0);
              const nombre = creances.filter((c) => montantTranche(c, cle) > 0).length;
              const retard = cle !== "tout" && cle !== "aEchoir";
              return (
                <button
                  key={cle}
                  type="button"
                  aria-pressed={tranche === cle}
                  onClick={() => changer(setTranche)(cle)}
                  className={cn(
                    "rounded-2xl border bg-white px-4 py-4 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none dark:bg-white/[0.03]",
                    tranche === cle
                      ? "border-brand-500 ring-1 ring-brand-500 dark:border-brand-400 dark:ring-brand-400"
                      : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
                  )}
                >
                  <span className="block text-sm text-gray-500 dark:text-gray-400">{t(`tranches.${cle}`)}</span>
                  <span
                    className={cn(
                      "mt-1 block text-lg font-semibold tabular-nums",
                      retard && montant > 0
                        ? cle === "r30"
                          ? "text-amber-600 dark:text-amber-400"
                          : "text-red-600 dark:text-red-400"
                        : "text-gray-800 dark:text-white/90",
                    )}
                  >
                    {formatMontant(montant)}
                  </span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400">{t("revendeursCount", { nombre })}</span>
                </button>
              );
            })}
          </div>

          <Card className="gap-0 p-0 sm:p-0">
            <div className="flex flex-col gap-3 border-b border-gray-200 p-5 xl:flex-row xl:items-center xl:justify-between dark:border-gray-800">
              <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                <Tabs value={onglet} onValueChange={(valeur) => changer(setOnglet)(valeur as typeof onglet)}>
                  <TabsList variant="line">
                    <TabsTrigger value="revendeurs">{t("onglets.revendeurs")}</TabsTrigger>
                    <TabsTrigger value="echeancier">{t("onglets.echeancier")}</TabsTrigger>
                  </TabsList>
                </Tabs>
                <SearchInput value={search} onChange={changer(setSearch)} placeholder={t("recherche")} className="sm:w-64" />
                <OptionSelect
                  value={commercial}
                  onChange={changer(setCommercial)}
                  aria-label={t("commercial")}
                  className="w-full sm:w-52"
                  options={[{ value: TOUS, label: t("tousCommerciaux") }, ...commerciaux.map(([id, nom]) => ({ value: id, label: nom }))]}
                />
              </div>
              {onglet === "revendeurs" && (
                <Button type="button" variant="outline" onClick={exporter} disabled={lignesRevendeurs.length === 0}>
                  <DownloadIcon />
                  {t("exporter")}
                </Button>
              )}
            </div>

            {total === 0 ? (
              <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
                {data.creances.length === 0 ? t("aucune") : t("aucuneFiltre")}
              </p>
            ) : onglet === "revendeurs" ? (
              <div className="relative max-w-full overflow-x-auto">
                <Table>
                  <TableHeader className={tableClasses.head}>
                    <TableRow>
                      <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.revendeur")}</TableCell>
                      <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.du")}</TableCell>
                      <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.retard")}</TableCell>
                      <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.anciennete")}</TableCell>
                      <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.relance")}</TableCell>
                      <TableCell isHeader className={tableClasses.headCell}>
                        <span className="sr-only">{t("colonnes.actions")}</span>
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className={tableClasses.body}>
                    {tranchePage(lignesRevendeurs).map((c) => (
                      <TableRow key={c.revendeur_id}>
                        <TableCell className={tableClasses.cell}>
                          <Link to={revendeurPath(c.revendeur_id)} className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90">
                            {c.revendeur_nom}
                          </Link>
                          {c.revendeur_statut === "suspendu" && (
                            <Badge size="sm" color="dark" className="ms-2">
                              {t("suspendu")}
                            </Badge>
                          )}
                          <p className={cn("text-xs whitespace-nowrap", tableClasses.muted)}>
                            {[c.zone_nom, c.commercial_nom].filter(Boolean).join(" · ") || "—"}
                          </p>
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                          <p className="font-medium">{formatMontant(c.total_du)}</p>
                          {c.plafond_credit > 0 && (
                            <p className={cn("text-xs", tableClasses.muted)}>{t("plafond", { montant: formatMontant(c.plafond_credit) })}</p>
                          )}
                        </TableCell>
                        <TableCell
                          className={cn(
                            tableClasses.cell,
                            "text-end whitespace-nowrap tabular-nums",
                            c.total_en_retard > 0 && "font-semibold text-red-600 dark:text-red-400",
                          )}
                        >
                          {c.total_en_retard > 0 ? formatMontant(c.total_en_retard) : "—"}
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "min-w-40")}>
                          <BarreAnciennete creance={c} />
                          <p className={cn("mt-1 text-xs whitespace-nowrap", tableClasses.muted)}>
                            {c.jours_retard_max > 0
                              ? t("joursRetard", { jours: c.jours_retard_max })
                              : c.prochaine_echeance
                                ? t("prochaine", { date: formatDate(c.prochaine_echeance) })
                                : "—"}
                          </p>
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                          {c.derniere_relance_le ? formatDate(c.derniere_relance_le) : <span className={tableClasses.muted}>{t("jamais")}</span>}
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end")}>
                          <Button type="button" size="sm" variant="outline" onClick={() => relancer(c.revendeur_id)}>
                            {t(c.total_en_retard > 0 ? "relancer" : "rappeler")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="relative max-w-full overflow-x-auto">
                <Table>
                  <TableHeader className={tableClasses.head}>
                    <TableRow>
                      <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.echeance")}</TableCell>
                      <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.commande")}</TableCell>
                      <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.revendeur")}</TableCell>
                      <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.reste")}</TableCell>
                      <TableCell isHeader className={tableClasses.headCell}>
                        <span className="sr-only">{t("colonnes.actions")}</span>
                      </TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className={tableClasses.body}>
                    {tranchePage(lignesEcheances).map((e) => (
                      <TableRow key={e.commande_id}>
                        <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                          <p>{formatDate(e.date_echeance)}</p>
                          <p className={cn("text-xs", e.jours_retard > 0 ? "font-medium text-red-600 dark:text-red-400" : tableClasses.muted)}>
                            {e.jours_retard > 0 ? t("joursRetard", { jours: e.jours_retard }) : t("aVenir")}
                          </p>
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                          <Link to={commandePath(e.commande_id)} className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                            {e.numero}
                          </Link>
                          <p className={cn("text-xs", tableClasses.muted)}>{e.agent_nom ?? t("bureau")}</p>
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                          <Link to={revendeurPath(e.revendeur_id)} className="hover:text-brand-500">
                            {e.revendeur_nom}
                          </Link>
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                          <p className="font-medium">{formatMontant(e.reste_du)}</p>
                          {e.reste_du < e.montant && (
                            <p className={cn("text-xs", tableClasses.muted)}>{t("sur", { montant: formatMontant(e.montant) })}</p>
                          )}
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end")}>
                          <Button type="button" size="sm" variant="outline" onClick={() => relancer(e.revendeur_id, e.commande_id)}>
                            {t(e.jours_retard > 0 ? "relancer" : "rappeler")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
            {total > 0 && <TablePagination page={currentPage} total={total} onPageChange={setPage} />}
          </Card>
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("legende")}</p>
        </div>
      )}

      <RelanceDialog cible={cible} onClose={() => setCible(null)} onDone={reload} />
    </>
  );
}

const SEGMENTS = [
  { cle: "a_echoir", classe: "bg-gray-300 dark:bg-gray-600" },
  { cle: "retard_30", classe: "bg-amber-400" },
  { cle: "retard_60", classe: "bg-orange-500" },
  { cle: "retard_90", classe: "bg-red-500" },
  { cle: "retard_plus", classe: "bg-red-800" },
] as const;

/** La dette d'un revendeur, de la part à échoir (gris) au retard de plus de 90 jours (rouge foncé). */
function BarreAnciennete({ creance }: { creance: Creance }) {
  return (
    <div className="flex h-2 w-full overflow-hidden rounded-full bg-gray-100 dark:bg-gray-800">
      {SEGMENTS.map((s) =>
        creance[s.cle] > 0 ? (
          <span key={s.cle} className={s.classe} style={{ width: `${(creance[s.cle] / creance.total_du) * 100}%` }} />
        ) : null,
      )}
    </div>
  );
}
