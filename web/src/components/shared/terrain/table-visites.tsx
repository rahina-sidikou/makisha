import { OptionSelect } from "@/components/shared/option-select";
import { tableClasses } from "@/components/shared/table-classes";
import { PAGE_SIZE, TablePagination } from "@/components/shared/table-pagination";
import { PassageBadge } from "@/components/shared/terrain/passage-badge";
import { PhotoVisiteDialog } from "@/components/shared/terrain/photo-visite-dialog";
import { ResultatVisite } from "@/components/shared/terrain/resultat-visite";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useTranslations } from "@/i18n";
import { CameraIcon } from "@/icons";
import type { Visite } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatDateHeure, formatDistance, formatDuree } from "@/utils/format";
import { useState } from "react";

type FiltreVisites = "toutes" | "nonConfirmees" | "sansResultat";
const FILTRES: readonly FiltreVisites[] = ["toutes", "nonConfirmees", "sansResultat"];

const garder = (visite: Visite, filtre: FiltreVisites) =>
  filtre === "toutes" ||
  (filtre === "nonConfirmees" && !visite.passage_confirme) ||
  (filtre === "sansResultat" && visite.motif_sans_resultat !== null);

interface TableVisitesProps {
  visites: Visite[];
  /** Fiche d'un commercial : on montre le point de vente ; fiche d'un revendeur : le commercial. */
  colonne: "revendeur" | "commercial";
}

/** Les visites et leur preuve de passage, avec photo et motif si non confirmé. */
export function TableVisites({ visites: data, colonne }: TableVisitesProps) {
  const t = useTranslations("terrain.visites");
  const tObjets = useTranslations("terrain.objets");

  const [filtre, setFiltre] = useState<FiltreVisites>("toutes");
  const [page, setPage] = useState(1);
  const [photo, setPhoto] = useState<Visite | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);

  const filtrees = data.filter((visite) => garder(visite, filtre));
  const pageCount = Math.max(1, Math.ceil(filtrees.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibles = filtrees.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <Card className="gap-0 p-0 sm:p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 p-5 dark:border-gray-800">
        <p className="text-base font-medium text-gray-800 dark:text-white/90">
          {t("count", { count: filtrees.length })}
        </p>
        <OptionSelect
          value={filtre}
          onChange={(value) => {
            setFiltre(value as FiltreVisites);
            setPage(1);
          }}
          options={FILTRES.map((value) => ({ value, label: t(`filtres.${value}`) }))}
          aria-label={t("filtres.label")}
          className="w-full sm:w-64"
        />
      </div>

      {filtrees.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-gray-500 dark:text-gray-400">
          {data.length === 0 ? t("empty") : t("emptyFiltre")}
        </p>
      ) : (
        <>
          <div className="relative max-w-full overflow-x-auto">
            <Table className="">
              <TableHeader className={tableClasses.head}>
                <TableRow>
                  <TableCell isHeader className={tableClasses.headCell}>
                    {t("colonnes.arrivee")}
                  </TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>
                    {t(colonne === "revendeur" ? "colonnes.revendeur" : "colonnes.commercial")}
                  </TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>
                    {t("colonnes.duree")}
                  </TableCell>
                  <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>
                    {t("colonnes.distance")}
                  </TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>
                    {t("colonnes.passage")}
                  </TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>
                    {t("colonnes.resultat")}
                  </TableCell>
                  <TableCell isHeader className={tableClasses.headCell}>
                    <span className="sr-only">{t("colonnes.photo")}</span>
                  </TableCell>
                </TableRow>
              </TableHeader>
              <TableBody className={tableClasses.body}>
                {visibles.map((visite) => (
                  <TableRow key={visite.id}>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                      {formatDateHeure(visite.arrivee_le)}
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <p className="font-medium whitespace-nowrap text-gray-800 dark:text-white/90">
                        {colonne === "revendeur" ? visite.revendeur_nom : (visite.agent_nom ?? "—")}
                      </p>
                      <p className={cn("text-xs whitespace-nowrap", tableClasses.muted)}>
                        {[
                          tObjets(visite.objet),
                          colonne === "revendeur" ? visite.zone_nom : visite.code_agent,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                      {visite.duree_minutes === null ? t("enCours") : formatDuree(visite.duree_minutes)}
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                      {visite.distance_pdv_m === null ? "—" : formatDistance(visite.distance_pdv_m)}
                    </TableCell>
                    <TableCell className={tableClasses.cell}>
                      <PassageBadge confirme={visite.passage_confirme} raison={visite.raison_non_confirme} />
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "min-w-56")}>
                      <ResultatVisite visite={visite} />
                      {visite.notes && (
                        <p className={cn("mt-1.5 text-xs", tableClasses.muted)}>{visite.notes}</p>
                      )}
                    </TableCell>
                    <TableCell className={cn(tableClasses.cell, "text-end")}>
                      {!visite.passage_confirme && (
                        <Button
                          type="button"
                          variant="outline"
                          size="xs"
                          onClick={() => {
                            setPhoto(visite);
                            setPhotoOpen(true);
                          }}
                        >
                          <CameraIcon />
                          {t("preuve")}
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <TablePagination page={currentPage} total={filtrees.length} onPageChange={setPage} />
        </>
      )}

      <PhotoVisiteDialog open={photoOpen} onOpenChange={setPhotoOpen} visite={photo} />
    </Card>
  );
}
