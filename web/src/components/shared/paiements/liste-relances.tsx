import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { tableClasses } from "@/components/shared/table-classes";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown";
import { Field, FieldLabel } from "@/components/ui/field";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { commandePath, revendeurPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon, VerticalDotsIcon } from "@/icons";
import { marquerRelance, ouvrirRelance, type Relance } from "@/lib/paiements";
import { cn } from "@/utils";
import { formatDateHeure, formatMontant, formatTelephone } from "@/utils/format";
import { useState } from "react";
import { Link } from "react-router";
import { StatutRelanceBadge } from "./badges";
import { RelanceDialog, type CibleRelance } from "./relance-dialog";

interface ListeRelancesProps {
  relances: Relance[];
  onChanged: () => void;
  /** Sur la fiche d'un revendeur, sa colonne est inutile. */
  sansRevendeur?: boolean;
}

/** Les relances, avec « Envoyer » en un clic, « Échec » (motif) et « Annuler ». */
export function ListeRelances({ relances, onChanged, sansRevendeur = false }: ListeRelancesProps) {
  const t = useTranslations("relances");
  const tCanaux = useTranslations("relances.canaux");
  const [echec, setEchec] = useState<Relance | null>(null);
  const [annulation, setAnnulation] = useState<Relance | null>(null);
  const [cible, setCible] = useState<CibleRelance | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  const message = (resultat: Awaited<ReturnType<typeof marquerRelance>>) =>
    resultat ? (resultat.cle === "regle" ? resultat.message : t("refuse")) : null;

  const envoyer = async (r: Relance) => {
    ouvrirRelance(r.canal, r.destinataire, r.message);
    setErreur(null);
    const resultat = await marquerRelance(r.id, "envoyee");
    if (resultat) setErreur(message(resultat));
    else onChanged();
  };

  const reessayer = (r: Relance) =>
    setCible({
      revendeurId: r.revendeur_id,
      revendeurNom: r.revendeur_nom,
      telephone: r.destinataire,
      commandeId: r.commande_id,
      commandeNumero: r.commande_numero,
      avant: r.date_echeance !== null && r.date_echeance >= r.planifiee_le.slice(0, 10),
    });

  return (
    <>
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
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.quand")}</TableCell>
              {!sansRevendeur && <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.revendeur")}</TableCell>}
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.objet")}</TableCell>
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.message")}</TableCell>
              <TableCell isHeader className={tableClasses.headCell}>{t("colonnes.statut")}</TableCell>
              <TableCell isHeader className={tableClasses.headCell}>
                <span className="sr-only">{t("colonnes.actions")}</span>
              </TableCell>
            </TableRow>
          </TableHeader>
          <TableBody className={tableClasses.body}>
            {relances.map((r) => (
              <TableRow key={r.id}>
                <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                  <p>{formatDateHeure(r.envoyee_le ?? r.planifiee_le)}</p>
                  <p className={cn("text-xs", tableClasses.muted)}>
                    {tCanaux(r.canal)} · {formatTelephone(r.destinataire)}
                  </p>
                </TableCell>
                {!sansRevendeur && (
                  <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                    <Link to={revendeurPath(r.revendeur_id)} className="font-medium text-gray-800 hover:text-brand-500 dark:text-white/90">
                      {r.revendeur_nom}
                    </Link>
                    {r.revendeur_code && <p className={cn("text-xs", tableClasses.muted)}>{r.revendeur_code}</p>}
                  </TableCell>
                )}
                <TableCell className={cn(tableClasses.cell, "whitespace-nowrap")}>
                  {r.commande_id && r.commande_numero ? (
                    <>
                      <Link to={commandePath(r.commande_id)} className="text-brand-500 hover:text-brand-600">
                        {r.commande_numero}
                      </Link>
                      {r.reste_du !== null && (
                        <p className={cn("text-xs tabular-nums", tableClasses.muted)}>
                          {r.reste_du > 0 ? t("reste", { montant: formatMontant(r.reste_du) }) : t("payee")}
                        </p>
                      )}
                    </>
                  ) : (
                    <span className={tableClasses.muted}>{t("general")}</span>
                  )}
                </TableCell>
                <TableCell className={tableClasses.cell}>
                  <p className="line-clamp-2 max-w-80 text-sm" title={r.message}>
                    {r.message}
                  </p>
                </TableCell>
                <TableCell className={tableClasses.cell}>
                  <StatutRelanceBadge statut={r.statut} />
                  {r.erreur && <p className={cn("mt-1 max-w-48 text-xs", tableClasses.muted)}>{r.erreur}</p>}
                </TableCell>
                <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap")}>
                  {r.statut === "planifiee" ? (
                    <div className="inline-flex items-center gap-1">
                      <Button type="button" size="sm" onClick={() => void envoyer(r)}>
                        {t(r.canal === "appel" ? "actions.appeler" : "actions.envoyer")}
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          render={<Button variant="ghost" size="icon-sm" aria-label={t("actions.menu", { revendeur: r.revendeur_nom })} />}
                        >
                          <VerticalDotsIcon />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => setEchec(r)}>{t("actions.echec")}</DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setAnnulation(r)}>{t("actions.annuler")}</DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ) : r.statut === "echouee" && (r.reste_du ?? 1) > 0 ? (
                    <Button type="button" size="sm" variant="outline" onClick={() => reessayer(r)}>
                      {t("actions.reessayer")}
                    </Button>
                  ) : null}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <EchecDialog
        relance={echec}
        onClose={() => setEchec(null)}
        onValider={async (motif) => {
          if (!echec) return null;
          const resultat = message(await marquerRelance(echec.id, "echouee", motif));
          if (!resultat) onChanged();
          return resultat;
        }}
      />
      <ConfirmDialog
        open={annulation !== null}
        onOpenChange={(open) => !open && setAnnulation(null)}
        title={t("annulation.titre")}
        description={t("annulation.description", { revendeur: annulation?.revendeur_nom ?? "" })}
        confirmLabel={t("actions.annuler")}
        destructive
        onConfirm={async () => {
          if (!annulation) return null;
          const resultat = message(await marquerRelance(annulation.id, "annulee"));
          if (!resultat) onChanged();
          return resultat;
        }}
      />
      <RelanceDialog cible={cible} onClose={() => setCible(null)} onDone={onChanged} />
    </>
  );
}

function EchecDialog({
  relance,
  onClose,
  onValider,
}: {
  relance: Relance | null;
  onClose: () => void;
  onValider: (motif: string) => Promise<string | null>;
}) {
  return (
    <Dialog open={relance !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">{relance && <EchecFormulaire onClose={onClose} onValider={onValider} />}</DialogContent>
    </Dialog>
  );
}

function EchecFormulaire({ onClose, onValider }: { onClose: () => void; onValider: (motif: string) => Promise<string | null> }) {
  const t = useTranslations("relances.echec");
  const tCommon = useTranslations("common");
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("titre")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>
      <Field>
        <FieldLabel className="mb-1.5 block">{t("motif")}</FieldLabel>
        <Textarea rows={3} value={motif} onChange={(event) => setMotif(event.target.value)} placeholder={t("exemple")} />
      </Field>
      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={enCours}>
          {tCommon("cancel")}
        </Button>
        <Button
          type="button"
          disabled={enCours || motif.trim().length < 3}
          onClick={() => {
            setEnCours(true);
            void onValider(motif.trim()).then((resultat) => {
              setEnCours(false);
              if (resultat) setErreur(resultat);
              else onClose();
            });
          }}
        >
          {t("bouton")}
        </Button>
      </DialogFooter>
    </div>
  );
}
