import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { tableClasses } from "@/components/shared/table-classes";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { stockEntrepotPath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { PencilIcon, PlusIcon } from "@/icons";
import { activerEntrepot, chargerEntrepots, type Entrepot } from "@/lib/stock";
import { cn } from "@/utils";
import { useState } from "react";
import { Link } from "react-router";
import { EntrepotDialog } from "./entrepot-dialog";

export default function EntrepotsPage() {
  const t = useTranslations("stock.entrepots");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerEntrepots, null);

  const [formulaire, setFormulaire] = useState<{ entrepot: Entrepot | null } | null>(null);
  const [aBasculer, setABasculer] = useState<Entrepot | null>(null);

  return (
    <>
      <PageMeta title={t("title")} description={tPages("entrepots")} />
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
          <Card className="gap-0 p-0 sm:p-0">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-5 dark:border-gray-800">
              <div>
                <CardTitle className="mb-0">{t("entrepots")}</CardTitle>
                <p className="text-sm text-gray-500 dark:text-gray-400">{t("entrepotsAide")}</p>
              </div>
              <Button type="button" onClick={() => setFormulaire({ entrepot: null })}>
                <PlusIcon />
                {t("ajouter")}
              </Button>
            </div>
            <div className="relative max-w-full overflow-x-auto">
              <Table>
                <TableHeader className={tableClasses.head}>
                  <TableRow>
                    {(["entrepot", "zone", "responsable"] as const).map((cle) => (
                      <TableCell key={cle} isHeader className={tableClasses.headCell}>
                        {t(`colonnes.${cle}`)}
                      </TableCell>
                    ))}
                    <TableCell isHeader className={tableClasses.headCell}>
                      <span className="sr-only">{tCommon("actions")}</span>
                    </TableCell>
                  </TableRow>
                </TableHeader>
                <TableBody className={tableClasses.body}>
                  {data.entrepots.map((e) => (
                    <TableRow key={e.id}>
                      <TableCell className={tableClasses.cell}>
                        <span className="font-medium text-gray-800 dark:text-white/90">{e.nom}</span>
                        {!e.actif && (
                          <Badge size="sm" color="light" className="ms-2">
                            {t("desactive")}
                          </Badge>
                        )}
                        <p className={cn("text-xs", tableClasses.muted)}>{e.adresse ?? "—"}</p>
                      </TableCell>
                      <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{e.zone_nom ?? "—"}</TableCell>
                      <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{e.responsable_nom ?? "—"}</TableCell>
                      <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap")}>
                        <div className="flex justify-end gap-2">
                          <Button variant="outline" size="sm" nativeButton={false} render={<Link to={stockEntrepotPath(e.id)} />}>
                            {t("voirStock")}
                          </Button>
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="ghost"
                            aria-label={t("modifier", { nom: e.nom })}
                            onClick={() => setFormulaire({ entrepot: e })}
                          >
                            <PencilIcon />
                          </Button>
                          <Button type="button" size="sm" variant="outline" onClick={() => setABasculer(e)}>
                            {e.actif ? t("desactiver") : t("reactiver")}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </Card>

          <EntrepotDialog
            open={formulaire !== null}
            onOpenChange={(open) => !open && setFormulaire(null)}
            entrepot={formulaire?.entrepot ?? null}
            zones={data.zones}
            responsables={data.responsables}
            onDone={reload}
          />
          <ConfirmDialog
            open={aBasculer !== null}
            onOpenChange={(open) => !open && setABasculer(null)}
            title={t(aBasculer?.actif ? "confirmerDesactiver" : "confirmerReactiver", { nom: aBasculer?.nom ?? "" })}
            description={t(aBasculer?.actif ? "confirmerDesactiverAide" : "confirmerReactiverAide")}
            confirmLabel={aBasculer?.actif ? t("desactiver") : t("reactiver")}
            destructive={aBasculer?.actif === true}
            onConfirm={async () => {
              if (!aBasculer) return null;
              const echec = await activerEntrepot(aBasculer.id, !aBasculer.actif);
              if (echec) return echec.message;
              reload();
              return null;
            }}
          />
        </div>
      )}
    </>
  );
}
