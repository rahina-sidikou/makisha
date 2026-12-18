import { SearchInput } from "@/components/shared/search-input";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { StatutLivraisonBadge } from "@/components/shared/tournees/badges";
import { LivraisonPanneau } from "@/components/shared/tournees/livraison-panneau";
import { PlanifierDialog, type CommandeAPlanifier } from "@/components/shared/tournees/planifier-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { commandePath, tourneePath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import type { CommandeALivrer, Livraison } from "@/lib/tournees";
import { cn } from "@/utils";
import { formatDate, formatDateHeure, formatJour, formatMontant, formatNombre } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";
import { estDansLaVue, trouverCommande, trouverLivraison, VUES, type Vue } from "./data";

interface LivraisonsProps {
  livraisons: Livraison[];
  aLivrer: CommandeALivrer[];
  onChanged: () => void;
}

/** Ce qu'il reste à planifier, ce qui est prévu, parti, échoué ou livré. */
export function Livraisons({ livraisons, aLivrer, onChanged }: LivraisonsProps) {
  const t = useTranslations("tournees.livraisons");
  const [vue, setVue] = useState<Vue>(aLivrer.length > 0 ? "aPlanifier" : "planifiee");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [aPlanifier, setAPlanifier] = useState<{ commande: CommandeAPlanifier; remplaceId: string | null } | null>(null);

  const reprises = new Set(livraisons.flatMap((l) => (l.remplace_id ? [l.remplace_id] : [])));
  const commandes = aLivrer.filter((c) => trouverCommande(c, search));
  const trouvees = livraisons.filter((l) => trouverLivraison(l, search));
  const compter = (cle: Vue) =>
    cle === "aPlanifier" ? commandes.length : trouvees.filter((l) => estDansLaVue(l, cle, reprises)).length;

  const liste = vue === "aPlanifier" ? [] : trouvees.filter((l) => estDansLaVue(l, vue, reprises));
  const total = vue === "aPlanifier" ? commandes.length : liste.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const debut = (currentPage - 1) * PAGE_SIZE;

  return (
    <div className="grid min-w-0 grid-cols-1 gap-6">
      <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-5" role="group" aria-label={t("vues.label")}>
        {VUES.map((cle) => {
          const nombre = compter(cle);
          return (
            <button
              key={cle}
              type="button"
              aria-pressed={vue === cle}
              onClick={() => {
                setVue(cle);
                setPage(1);
              }}
              className={cn(
                "rounded-2xl border bg-white px-5 py-4 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none dark:bg-white/[0.03]",
                vue === cle
                  ? "border-brand-500 ring-1 ring-brand-500 dark:border-brand-400 dark:ring-brand-400"
                  : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
              )}
            >
              <span className="block text-sm text-gray-500 dark:text-gray-400">{t(`vues.${cle}`)}</span>
              <span
                className={cn(
                  "mt-1 block text-xl font-semibold tabular-nums",
                  (cle === "aPlanifier" || cle === "echouee") && nombre > 0
                    ? cle === "echouee"
                      ? "text-red-600 dark:text-red-400"
                      : "text-amber-600 dark:text-amber-400"
                    : "text-gray-800 dark:text-white/90",
                )}
              >
                {formatNombre(nombre)}
              </span>
            </button>
          );
        })}
      </div>

      <Card className="gap-0 p-0 sm:p-0">
        <div className="border-b border-gray-200 p-5 dark:border-gray-800">
          <SearchInput
            value={search}
            onChange={(value) => {
              setSearch(value);
              setPage(1);
            }}
            placeholder={t("recherche")}
            className="sm:w-72"
          />
        </div>

        {total === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">{t(`vides.${vue}`)}</p>
        ) : vue === "aPlanifier" ? (
          <div className="relative max-w-full overflow-x-auto">
            <Table>
              <TableHeader className={tableClasses.head}>
                <TableRow>
                  {(["commande", "revendeur", "souhaitee", "derniere"] as const).map((cle) => (
                    <TableCell key={cle} isHeader className={tableClasses.headCell}>
                      {t(`colonnes.${cle}`)}
                    </TableCell>
                  ))}
                  <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.montant")}</TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>
                    <span className="sr-only">{t("colonnes.action")}</span>
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className={tableClasses.body}>
                {commandes.slice(debut, debut + PAGE_SIZE).map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className={tableClasses.cell}>
                      <Link to={commandePath(c.id)} className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90">
                        {c.numero}
                      </Link>
                      <p className={cn("text-xs", tableClasses.muted)}>{formatDate(c.date_commande)}</p>
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <p className="whitespace-nowrap">{c.revendeur_nom}</p>
                      <p className={cn("text-xs", tableClasses.muted)}>{c.zone_nom ?? "—"}</p>
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                      {c.date_livraison_souhaitee ? formatJour(c.date_livraison_souhaitee) : "—"}
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      {c.derniere_livraison ? <StatutLivraisonBadge statut={c.derniere_livraison} /> : <span className={tableClasses.muted}>{t("jamais")}</span>}
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                      {formatMontant(c.montant_total)}
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "text-end")}>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() =>
                          setAPlanifier({
                            commande: { id: c.id, numero: c.numero, revendeur_nom: c.revendeur_nom },
                            remplaceId: c.a_reprendre_id,
                          })
                        }
                      >
                        {t("planifier")}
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
                  {(["commande", "revendeur", "livreur", "date", "tournee", "statut"] as const).map((cle) => (
                    <TableCell key={cle} isHeader className={tableClasses.headCell}>
                      {t(`colonnes.${cle}`)}
                    </TableCell>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody className={tableClasses.body}>
                {liste.slice(debut, debut + PAGE_SIZE).map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className={tableClasses.cell}>
                      <button
                        type="button"
                        onClick={() => setOuverte(l.id)}
                        className="font-medium whitespace-nowrap text-gray-800 hover:text-brand-500 dark:text-white/90 dark:hover:text-brand-400"
                      >
                        {l.commande_numero}
                      </button>
                      <p className={cn("text-xs", tableClasses.muted)}>{formatMontant(l.commande_montant)}</p>
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <p className="whitespace-nowrap">{l.revendeur_nom}</p>
                      <p className={cn("text-xs", tableClasses.muted)}>{l.zone_nom ?? "—"}</p>
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{l.livreur_nom ?? t("entrepot")}</TableCell>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                      {l.livree_le ? formatDateHeure(l.livree_le) : l.date_prevue ? formatJour(l.date_prevue) : "—"}
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                      {l.tournee_id ? (
                        <Link to={tourneePath(l.tournee_id)} className="text-brand-500 hover:text-brand-600">
                          {l.tournee_nom ?? t("voirTournee")}
                        </Link>
                      ) : (
                        <span className={tableClasses.muted}>{t("horsTournee")}</span>
                      )}
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <StatutLivraisonBadge statut={l.statut} />
                      {l.statut === "echouee" && l.motif_echec && (
                        <p className={cn("mt-1 max-w-56 text-xs", tableClasses.muted)}>{l.motif_echec}</p>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {total > PAGE_SIZE && <TablePagination page={currentPage} total={total} onPageChange={setPage} />}
        <p className="border-t border-gray-200 px-5 py-3 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">{t("legende")}</p>
      </Card>

      <LivraisonPanneau livraisonId={ouverte} onClose={() => setOuverte(null)} onChanged={onChanged} />
      <PlanifierDialog
        open={aPlanifier !== null}
        onOpenChange={(open) => !open && setAPlanifier(null)}
        commande={aPlanifier?.commande ?? null}
        remplaceId={aPlanifier?.remplaceId ?? null}
        onDone={onChanged}
      />
    </div>
  );
}
