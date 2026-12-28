import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { FilterIcon } from "@/icons";
import { chargerJournal, chargerUtilisateursJournal, LIMITE_JOURNAL, type EntreeJournal, type FiltresJournal } from "@/lib/administration";
import { cn } from "@/utils";
import { formatDateHeure } from "@/utils/format";
import { useState } from "react";

const TOUS = "";
const TABLES = [
  "commandes", "commande_lignes", "paiements", "paiement_affectations", "livraisons", "tournees", "revendeurs", "profiles",
  "produits", "prix_paliers", "couts_produits", "promotions", "categories_produit", "lots", "entrepots", "zones",
  "modes_paiement", "parametres", "objectifs_commerciaux", "echeances", "livraison_lignes", "releves_stock",
] as const;
const ACTIONS = ["INSERT", "UPDATE", "DELETE"] as const;
const couleurs = { INSERT: "success", UPDATE: "light", DELETE: "error" } as const;
// Colonnes techniques qu'on ne montre pas dans le détail.
const CACHEES = new Set(["updated_at", "created_at", "id"]);

/** Journal d'activité (cahier, 3.14 et 4.14) : qui a fait quoi, quand, avant et après. Lecture seule. */
export default function JournalPage() {
  const t = useTranslations("administration.journal");
  const tTables = useTranslations("administration.journal.tables");
  const tActions = useTranslations("administration.journal.actions");
  const tReglages = useTranslations("administration.reglages.champs");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const [filtres, setFiltres] = useState<FiltresJournal>({ utilisateur: TOUS, table: TOUS, action: TOUS, du: "", au: "" });
  const [page, setPage] = useState(1);
  const [ouverte, setOuverte] = useState<EntreeJournal | null>(null);
  const utilisateurs = useRemoteData(chargerUtilisateursJournal, null);
  const { data, failed, loading, reload } = useRemoteData(chargerJournal, JSON.stringify(filtres));
  const filtrer = (cle: keyof FiltresJournal) => (valeur: string) => {
    setFiltres({ ...filtres, [cle]: valeur });
    setPage(1);
  };
  const actifs = [filtres.action, filtres.du, filtres.au].filter(Boolean).length;
  const liste = data ?? [];
  const pageCount = Math.max(1, Math.ceil(liste.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = liste.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const table = (nom: string) => ((TABLES as readonly string[]).includes(nom) ? tTables(nom as (typeof TABLES)[number]) : nom);
  // Un réglage s'affiche par son nom en français (« Logo »), pas par sa clé.
  const nomElement = (e: EntreeJournal) => {
    if (e.table_nom === "parametres" && e.libelle) {
      const nom = tReglages(e.libelle);
      if (!nom.endsWith(e.libelle)) return nom;
    }
    return e.libelle ?? e.enregistrement_id ?? "—";
  };

  return (
    <>
      <PageMeta title={t("title")} description={tPages("journal")} />
      <PageBreadcrumb pageTitle={t("title")} />

      <Card className="gap-0 p-0 sm:p-0">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-5 sm:flex-row sm:flex-wrap sm:items-center dark:border-gray-800">
          <OptionSelect
            value={filtres.utilisateur}
            onChange={filtrer("utilisateur")}
            aria-label={t("utilisateur")}
            className="w-full sm:w-56"
            options={[
              { value: TOUS, label: t("tousUtilisateurs") },
              { value: "systeme", label: t("systeme") },
              ...(utilisateurs.data ?? []).map((u) => ({ value: u.id, label: u.nom_complet })),
            ]}
          />
          <OptionSelect
            value={filtres.table}
            onChange={filtrer("table")}
            aria-label={t("element")}
            className="w-full sm:w-56"
            options={[{ value: TOUS, label: t("tousElements") }, ...TABLES.map((x) => ({ value: x, label: tTables(x) }))]}
          />
          <Popover>
            <PopoverTrigger render={<Button type="button" variant="outline" />}>
              <FilterIcon />
              {t("filtres")}
              {actifs > 0 && (
                <span className="flex size-5 items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">{actifs}</span>
              )}
            </PopoverTrigger>
            <PopoverContent align="start" className="grid w-80 gap-4 p-4">
              <OptionSelect
                value={filtres.action}
                onChange={filtrer("action")}
                aria-label={t("action")}
                options={[{ value: TOUS, label: t("toutesActions") }, ...ACTIONS.map((a) => ({ value: a, label: tActions(a) }))]}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input type="date" aria-label={t("du")} value={filtres.du} onChange={(e) => filtrer("du")(e.target.value)} />
                <Input type="date" aria-label={t("au")} value={filtres.au} onChange={(e) => filtrer("au")(e.target.value)} />
              </div>
              {actifs > 0 && (
                <Button type="button" variant="ghost" size="sm" onClick={() => setFiltres({ ...filtres, action: TOUS, du: "", au: "" })}>
                  {t("effacer")}
                </Button>
              )}
            </PopoverContent>
          </Popover>
        </div>
        <p className="border-b border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
          {t("aide", { limite: LIMITE_JOURNAL })}
        </p>

        {loading ? (
          <div aria-busy="true" className="p-5">
            <Skeleton className="h-64 rounded-xl bg-gray-200 dark:bg-gray-800" />
            <span className="sr-only">{tCommon("loading")}</span>
          </div>
        ) : failed ? (
          <div className="p-5">
            <LoadFailure onRetry={reload} />
          </div>
        ) : liste.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t("aucune")}</p>
        ) : (
          <>
            <div className="relative max-w-full overflow-x-auto">
              <Table>
                <TableHeader className={tableClasses.head}>
                  <TableRow>
                    {(["quand", "qui", "action", "element"] as const).map((c) => (
                      <TableCell key={c} isHeader className={tableClasses.headCell}>
                        {t(`colonnes.${c}`)}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody className={tableClasses.body}>
                  {visibles.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{formatDateHeure(e.created_at)}</TableCell>
                      <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                        {e.utilisateur_nom ?? <span className={tableClasses.muted}>{t("systeme")}</span>}
                      </TableCell>
                      <TableCell className={tableClasses.cell}>
                        <Badge size="sm" color={couleurs[e.action]}>
                          {tActions(e.action)}
                        </Badge>
                      </TableCell>
                      <TableCell className={tableClasses.cell}>
                        <button type="button" onClick={() => setOuverte(e)} className="text-start">
                          <span className="block text-xs text-gray-500 dark:text-gray-400">{table(e.table_nom)}</span>
                          <span className="block font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                            {nomElement(e)}
                          </span>
                        </button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <TablePagination page={currentPage} total={liste.length} onPageChange={setPage} />
          </>
        )}
      </Card>

      <Sheet open={ouverte !== null} onOpenChange={(open) => !open && setOuverte(null)}>
        <SheetContent className="w-full overflow-y-auto">
          {ouverte && <Detail entree={ouverte} table={table(ouverte.table_nom)} nom={nomElement(ouverte)} />}
        </SheetContent>
      </Sheet>
    </>
  );
}

/** Avant / après : seules les valeurs qui ont changé pour une modification. */
function Detail({ entree, table, nom }: { entree: EntreeJournal; table: string; nom: string }) {
  const t = useTranslations("administration.journal");
  const tActions = useTranslations("administration.journal.actions");
  const avant = entree.avant ?? {};
  const apres = entree.apres ?? {};
  const cles = [...new Set([...Object.keys(avant), ...Object.keys(apres)])]
    .filter((c) => !CACHEES.has(c))
    .filter((c) => entree.action !== "UPDATE" || JSON.stringify(avant[c]) !== JSON.stringify(apres[c]))
    .filter((c) => entree.action === "UPDATE" || (entree.action === "INSERT" ? apres[c] !== null : avant[c] !== null));
  const valeur = (v: unknown) => {
    if (v === null || v === undefined || v === "") return "—";
    if (typeof v === "boolean") return v ? t("oui") : t("non");
    if (typeof v === "string") return v.startsWith("data:image/") ? t("image") : v;
    if (typeof v === "number") return String(v);
    return JSON.stringify(v);
  };
  // Un nom de colonne sans traduction s'affiche lisiblement : « plafond credit ».
  const champ = (c: string) => {
    const libelle = t(`champs.${c}`);
    return libelle.endsWith(c) ? c.replaceAll("_", " ") : libelle;
  };

  return (
    <div className="grid gap-5">
      <SheetHeader className="p-0">
        <SheetTitle>{nom}</SheetTitle>
        <SheetDescription>
          {table} · {tActions(entree.action)} · {formatDateHeure(entree.created_at)} · {entree.utilisateur_nom ?? t("systeme")}
        </SheetDescription>
      </SheetHeader>
      {cles.length === 0 ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">{t("rienAMontrer")}</p>
      ) : (
        <dl className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
          {cles.map((c) => (
            <div key={c} className="grid gap-1 py-2.5">
              <dt className="text-xs font-medium text-gray-500 dark:text-gray-400">{champ(c)}</dt>
              {entree.action === "UPDATE" ? (
                <dd className="grid grid-cols-2 gap-3">
                  <span className="break-words text-red-700 line-through decoration-red-300 dark:text-red-400">{valeur(avant[c])}</span>
                  <span className="break-words text-green-700 dark:text-green-400">{valeur(apres[c])}</span>
                </dd>
              ) : (
                <dd className="break-words text-gray-800 dark:text-white/90">{valeur(entree.action === "INSERT" ? apres[c] : avant[c])}</dd>
              )}
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
