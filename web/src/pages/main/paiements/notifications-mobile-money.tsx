import { tableClasses } from "@/components/shared/table-classes";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { chargerNotificationsNonRapprochees, classerNotification } from "@/lib/integrations";
import { cn } from "@/utils";
import { formatDateHeure, formatMontant, formatTelephone } from "@/utils/format";
import { useState } from "react";

/**
 * Transactions signalées par un opérateur Mobile Money que la base n'a pas
 * pu rapprocher d'un encaissement (module 14). Rien ne s'affiche tant qu'il
 * n'y en a pas : sans opérateur branché, la page Paiements ne change pas.
 */
export function NotificationsMobileMoney({ onOuvrir }: { onOuvrir: (paiementId: string) => void }) {
  const t = useTranslations("paiements.notifications");
  const { data, reload } = useRemoteData(chargerNotificationsNonRapprochees, null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState<string | null>(null);

  // Liste vide, ou illisible (branchement pas encore installé) : rien à montrer.
  if (!data || data.length === 0) return null;

  const classer = async (id: string) => {
    setEnCours(id);
    setErreur(null);
    const resultat = await classerNotification(id);
    setEnCours(null);
    if (resultat) setErreur(resultat.cle === "regle" ? resultat.message : t("refuse"));
    else reload();
  };

  return (
    <Card className="gap-0 p-0 sm:p-0">
      <div className="border-b border-gray-200 p-5 dark:border-gray-800">
        <CardTitle className="mb-0">{t("titre", { nombre: data.length })}</CardTitle>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t("aide")}</p>
      </div>
      {erreur && (
        <Alert variant="destructive" className="m-5 w-auto">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}
      <div className="relative max-w-full overflow-x-auto">
        <Table>
          <TableHeader className={tableClasses.head}>
            <TableRow>
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.recue")}</TableCell>
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.transaction")}</TableCell>
              <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{t("colonnes.montant")}</TableCell>
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.encaissement")}</TableCell>
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.motif")}</TableCell>
              <TableCell isHeader className={tableClasses.headCell}>
                <span className="sr-only">{t("colonnes.actions")}</span>
              </TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className={tableClasses.body}>
            {data.map((n) => (
              <TableRow key={n.id}>
                <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>{formatDateHeure(n.recue_le)}</TableCell>
                <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                  <p className="font-medium text-gray-800 dark:text-white/90">{n.reference_transaction}</p>
                  <p className={cn("text-xs", tableClasses.muted)}>
                    {[n.mode_libelle, n.telephone && formatTelephone(n.telephone)].filter(Boolean).join(" · ")}
                  </p>
                </TableCell>
                <TableCell className={cn(tableClasses.cell, "text-end font-semibold whitespace-nowrap tabular-nums")}>
                  {formatMontant(n.montant)}
                </TableCell>
                <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                  {n.paiement_id ? (
                    <button
                      type="button"
                      onClick={() => onOuvrir(n.paiement_id!)}
                      className="text-start font-medium text-brand-500 hover:text-brand-600"
                    >
                      {n.paiement_numero ?? t("voir")}
                      {n.revendeur_nom && <span className={cn("block text-xs font-normal", tableClasses.muted)}>{n.revendeur_nom}</span>}
                    </button>
                  ) : (
                    <span className={tableClasses.muted}>{t("aucun")}</span>
                  )}
                </TableCell>
                <TableCell className={tableClasses.cell}>
                  <p className="max-w-72 text-sm">{n.motif}</p>
                </TableCell>
                <TableCell className={cn(tableClasses.cell, "text-end")}>
                  <Button type="button" size="sm" variant="outline" disabled={enCours === n.id} onClick={() => void classer(n.id)}>
                    {t("classer")}
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Card>
  );
}
