import { PaiementBadge, StatutCommandeBadge } from "@/components/shared/commandes/badges";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { StatutPaiementBadge } from "@/components/shared/paiements/badges";
import { PaiementPanneau } from "@/components/shared/paiements/paiement-panneau";
import { RelanceDialog, type CibleRelance } from "@/components/shared/paiements/relance-dialog";
import { SaisiePaiementDialog } from "@/components/shared/paiements/saisie-paiement-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { tableClasses } from "@/components/shared/table-classes";
import { StatutLivraisonBadge } from "@/components/shared/tournees/badges";
import { LivraisonPanneau } from "@/components/shared/tournees/livraison-panneau";
import { PlanifierDialog } from "@/components/shared/tournees/planifier-dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHeader, TableRow } from "@/components/ui/table";
import {
  commandeDocumentPath,
  commandeModifierPath,
  commercialPath,
  paths,
  revendeurPath,
} from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ArrowLeftIcon, CheckCircleIcon, DocIcon, PencilIcon, TrashBinIcon, TruckDeliveryIcon } from "@/icons";
import { chargerFicheCommande, confirmerDevis, passerEnPreparation, type Echec } from "@/lib/commandes";
import { cn } from "@/utils";
import { formatDate, formatDateHeure, formatMontant, formatNombre, formatTelephone, uniteAccordee } from "@/utils/format";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { AnnulationDialog } from "./annulation-dialog";

type Etape = "confirmer" | "preparer";

export default function CommandeFichePage() {
  const t = useTranslations("commandes");
  const tFiche = useTranslations("commandes.fiche");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { id = "" } = useParams();
  const { data, failed, loading, reload } = useRemoteData(chargerFicheCommande, id);

  const [etape, setEtape] = useState<Etape | null>(null);
  const [etapeOpen, setEtapeOpen] = useState(false);
  const [annulationOpen, setAnnulationOpen] = useState(false);
  const [livraisonOuverte, setLivraisonOuverte] = useState<string | null>(null);
  const [planifierOpen, setPlanifierOpen] = useState(false);
  const [paiementOuvert, setPaiementOuvert] = useState<string | null>(null);
  const [saisieOpen, setSaisieOpen] = useState(false);
  const [relance, setRelance] = useState<CibleRelance | null>(null);

  const commande = data?.commande ?? null;
  const modifiable = commande !== null && ["devis", "confirmee", "en_preparation"].includes(commande.statut);
  // Une livraison à planifier : commande confirmée, rien en attente, pas encore tout livré.
  const livraisons = data?.livraisons ?? [];
  const derniere = livraisons[livraisons.length - 1] ?? null;
  const aPlanifier =
    commande !== null &&
    ["confirmee", "en_preparation", "en_livraison"].includes(commande.statut) &&
    !livraisons.some((l) => l.statut === "planifiee" || l.statut === "en_cours");
  const message = (echec: Echec | null) => {
    if (!echec) {
      reload();
      return null;
    }
    return echec.cle === "regle" ? echec.message : t(`echecs.${echec.cle}`);
  };
  const lancer = (suivante: Etape) => {
    setEtape(suivante);
    setEtapeOpen(true);
  };

  return (
    <>
      <PageMeta title={commande?.numero ?? t("title")} description={tPages("commandes")} />
      <PageBreadcrumb pageTitle={t("title")} />
      <Link
        to={paths.commandes}
        className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-brand-500 dark:text-gray-400 dark:hover:text-brand-400"
      >
        <ArrowLeftIcon data-flip-rtl className="size-4" />
        {tFiche("retour")}
      </Link>

      {loading ? (
        <div className="grid gap-6" aria-busy="true">
          <Skeleton className="h-32 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed ? (
        <LoadFailure onRetry={reload} />
      ) : !data || !commande ? (
        <Card className="items-center py-12 text-center">
          <p className="text-base text-gray-700 dark:text-gray-300">{tFiche("introuvable")}</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <Card>
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
              <div className="grid gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">{commande.numero}</h3>
                  <StatutCommandeBadge statut={commande.statut} />
                  {commande.statut !== "devis" && commande.statut !== "annulee" && (
                    <PaiementBadge statut={commande.statut_paiement} enRetard={commande.en_retard} />
                  )}
                </div>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {tFiche("sousTitre", {
                    date: formatDate(commande.date_commande),
                    type: t(`types.${commande.type}`),
                    par: commande.cree_par_nom ?? "—",
                  })}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {commande.statut === "devis" && (
                  <Button type="button" onClick={() => lancer("confirmer")}>
                    <CheckCircleIcon />
                    {tFiche("actions.confirmer")}
                  </Button>
                )}
                {commande.statut === "confirmee" && (
                  <Button type="button" onClick={() => lancer("preparer")}>
                    <TruckDeliveryIcon />
                    {tFiche("actions.preparer")}
                  </Button>
                )}
                {modifiable && (
                  <Button variant="outline" nativeButton={false} render={<Link to={commandeModifierPath(commande.id)} />}>
                    <PencilIcon />
                    {tCommon("edit")}
                  </Button>
                )}
                <DropdownMenu>
                  <DropdownMenuTrigger render={<Button type="button" variant="outline" />}>
                    <DocIcon />
                    {tFiche("actions.documents")}
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {(commande.statut === "devis"
                      ? (["devis"] as const)
                      : (["bon-de-livraison", "facture"] as const)
                    ).map((type) => (
                      <DropdownMenuItem
                        key={type}
                        render={<a href={commandeDocumentPath(commande.id, type)} target="_blank" rel="noreferrer" />}
                      >
                        {tFiche(`documents.${type}`)}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                {commande.statut !== "livree" && commande.statut !== "annulee" && (
                  <Button type="button" variant="outline" onClick={() => setAnnulationOpen(true)}>
                    <TrashBinIcon />
                    {tFiche("actions.annuler")}
                  </Button>
                )}
              </div>
            </div>
          </Card>

          {commande.statut === "annulee" && (
            <Alert variant="warning">
              <TrashBinIcon />
              <AlertDescription className="text-gray-700 dark:text-gray-300">
                {tFiche("annulee", {
                  date: commande.annulee_le ? formatDateHeure(commande.annulee_le) : "—",
                  par: commande.annulee_par_nom ?? "—",
                  motif: commande.motif_annulation ?? "—",
                })}
              </AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Card className="gap-0 self-start p-0 sm:p-0">
              <div className="border-b border-gray-200 px-5 py-4 dark:border-gray-800">
                <CardTitle className="mb-0">{tFiche("lignes.title", { count: data.lignes.length })}</CardTitle>
              </div>
              <div className="relative max-w-full overflow-x-auto">
                <Table className="">
                  <TableHeader className={tableClasses.head}>
                    <TableRow>
                      <TableCell isHeader className={tableClasses.headCell}>{tFiche("lignes.produit")}</TableCell>
                      <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{tFiche("lignes.quantite")}</TableCell>
                      <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{tFiche("lignes.prix")}</TableCell>
                      <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{tFiche("lignes.remise")}</TableCell>
                      <TableCell isHeader className={cn(tableClasses.headCell, "text-end")}>{tFiche("lignes.montant")}</TableCell>
                    </TableRow>
                  </TableHeader>
                  <TableBody className={tableClasses.body}>
                    {data.lignes.map((ligne) => (
                      <TableRow key={ligne.id}>
                        <TableCell className={tableClasses.cell}>
                          <p className="font-medium text-gray-800 dark:text-white/90">{ligne.produit_nom}</p>
                          <p className={cn("text-xs", tableClasses.muted)}>
                            {[ligne.produit_code, ligne.promotion_nom].filter(Boolean).join(" · ")}
                          </p>
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                          <p>{formatNombre(ligne.quantite)} {uniteAccordee(ligne.unite, ligne.quantite)}</p>
                          {ligne.quantite_gratuite > 0 && (
                            <p className="text-xs font-medium text-green-600 dark:text-green-500">
                              {tFiche("lignes.offerts", { quantite: ligne.quantite_gratuite })}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                          {formatMontant(ligne.prix_unitaire)}
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end whitespace-nowrap tabular-nums")}>
                          {ligne.remise > 0 ? `−${formatMontant(ligne.remise)}` : "—"}
                        </TableCell>
                        <TableCell className={cn(tableClasses.cell, "text-end font-medium whitespace-nowrap tabular-nums")}>
                          {formatMontant(ligne.montant_ligne)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <dl className="grid gap-2 border-t border-gray-200 px-5 py-4 text-sm dark:border-gray-800">
                {[
                  { label: tFiche("totaux.brut"), value: formatMontant(commande.montant_brut) },
                  { label: tFiche("totaux.remises"), value: commande.montant_remise > 0 ? `−${formatMontant(commande.montant_remise)}` : "—" },
                ].map(({ label, value }) => (
                  <div key={label} className="flex justify-between gap-3 text-gray-600 dark:text-gray-400">
                    <dt>{label}</dt>
                    <dd className="tabular-nums">{value}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3 text-base font-semibold text-gray-800 dark:text-white/90">
                  <dt>{tFiche("totaux.total")}</dt>
                  <dd className="tabular-nums">{formatMontant(commande.montant_total)}</dd>
                </div>
              </dl>
              {commande.notes && (
                <p className="border-t border-gray-200 px-5 py-4 text-sm text-gray-600 dark:border-gray-800 dark:text-gray-400">
                  {tFiche("notes", { notes: commande.notes })}
                </p>
              )}
            </Card>

            <div className="grid content-start gap-6">
              <Card>
                <CardTitle className="mb-0">{tFiche("revendeur.title")}</CardTitle>
                <div className="grid gap-1 text-sm">
                  <Link to={revendeurPath(commande.revendeur_id)} className="font-medium text-brand-500 hover:text-brand-600 dark:text-brand-400">
                    {commande.revendeur_nom}
                  </Link>
                  <p className="text-gray-500 dark:text-gray-400">
                    {[commande.revendeur_code, commande.zone_nom, formatTelephone(commande.revendeur_telephone)].filter(Boolean).join(" · ")}
                  </p>
                  {commande.revendeur_adresse && <p className="text-gray-500 dark:text-gray-400">{commande.revendeur_adresse}</p>}
                  <p className="mt-2 text-gray-700 dark:text-gray-300">
                    {tFiche("revendeur.commercial")}{" "}
                    {commande.agent_id && commande.agent_nom ? (
                      <Link to={commercialPath(commande.agent_id)} className="font-medium text-brand-500 dark:text-brand-400">
                        {commande.agent_nom}
                      </Link>
                    ) : (
                      t("bureau")
                    )}
                  </p>
                </div>
              </Card>

              {commande.statut !== "devis" && commande.statut !== "annulee" && (
                <Card>
                  <CardTitle className="mb-0">{tFiche("paiement.title")}</CardTitle>
                  <dl className="grid gap-2 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt className="text-gray-500 dark:text-gray-400">{tFiche("paiement.paye")}</dt>
                      <dd className="font-medium tabular-nums">{formatMontant(commande.montant_paye)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-gray-500 dark:text-gray-400">{tFiche("paiement.reste")}</dt>
                      <dd className={cn("font-semibold tabular-nums", commande.en_retard ? "text-red-600 dark:text-red-400" : "text-gray-800 dark:text-white/90")}>
                        {formatMontant(commande.reste_du)}
                      </dd>
                    </div>
                    {commande.date_echeance && (
                      <div className="flex justify-between gap-3">
                        <dt className="text-gray-500 dark:text-gray-400">{tFiche("paiement.echeance")}</dt>
                        <dd className="tabular-nums">{formatDate(commande.date_echeance)}</dd>
                      </div>
                    )}
                  </dl>
                  {data.paiements.length === 0 ? (
                    <p className="text-xs text-gray-500 dark:text-gray-400">{tFiche("paiement.aucun")}</p>
                  ) : (
                    <ul className="grid gap-1 border-t border-gray-200 pt-3 text-sm dark:border-gray-800">
                      {data.paiements.map((p) => (
                        <li key={p.id}>
                          <button
                            type="button"
                            onClick={() => setPaiementOuvert(p.paiement_id)}
                            className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-start hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                          >
                            <span className="text-gray-600 dark:text-gray-400">
                              {formatDate(p.encaisse_le)} · {p.mode}
                              {p.statut !== "confirme" && (
                                <span className="ms-1.5 inline-block align-middle">
                                  <StatutPaiementBadge statut={p.statut} />
                                </span>
                              )}
                            </span>
                            <span className="tabular-nums">{formatMontant(p.montant)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  {commande.reste_du > 0 && (
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" size="sm" onClick={() => setSaisieOpen(true)}>
                        {tFiche("paiement.enregistrer")}
                      </Button>
                      {commande.date_echeance && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            setRelance({
                              revendeurId: commande.revendeur_id,
                              revendeurNom: commande.revendeur_nom,
                              telephone: commande.revendeur_telephone,
                              commandeId: commande.id,
                              commandeNumero: commande.numero,
                              avant: !commande.en_retard,
                            })
                          }
                        >
                          {tFiche(commande.en_retard ? "paiement.relancer" : "paiement.rappeler")}
                        </Button>
                      )}
                    </div>
                  )}
                </Card>
              )}

              <Card>
                <CardTitle className="mb-0">{tFiche("livraison.title")}</CardTitle>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {commande.date_livraison_souhaitee
                    ? tFiche("livraison.souhaitee", { date: formatDate(commande.date_livraison_souhaitee) })
                    : tFiche("livraison.pasDeDate")}
                </p>
                {data.livraisons.length > 0 && (
                  <ul className="grid gap-2 text-sm">
                    {data.livraisons.map((l) => (
                      <li key={l.id}>
                        <button
                          type="button"
                          onClick={() => setLivraisonOuverte(l.id)}
                          className="flex w-full items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-start hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                        >
                          <span className="text-gray-700 dark:text-gray-300">
                            {l.livree_le
                              ? tFiche("livraison.faite", { date: formatDate(l.livree_le) })
                              : tFiche("livraison.prevue", { date: l.date_prevue ? formatDate(l.date_prevue) : "—" })}
                            {l.livreur_nom && <span className="block text-xs text-gray-500 dark:text-gray-400">{l.livreur_nom}</span>}
                          </span>
                          <StatutLivraisonBadge statut={l.statut} />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {aPlanifier && (
                  <Button type="button" size="sm" onClick={() => setPlanifierOpen(true)}>
                    <TruckDeliveryIcon />
                    {tFiche(derniere?.statut === "echouee" || derniere?.statut === "partielle" ? "livraison.reprendre" : "livraison.planifier")}
                  </Button>
                )}
                {data.livraisons.length === 0 && !aPlanifier && (
                  <p className="text-xs text-gray-500 dark:text-gray-400">{tFiche("livraison.pasEncore")}</p>
                )}
              </Card>
            </div>
          </div>

          <LivraisonPanneau livraisonId={livraisonOuverte} onClose={() => setLivraisonOuverte(null)} onChanged={reload} />
          <PaiementPanneau paiementId={paiementOuvert} onClose={() => setPaiementOuvert(null)} onChanged={reload} />
          <SaisiePaiementDialog
            open={saisieOpen}
            onOpenChange={setSaisieOpen}
            revendeurId={commande.revendeur_id}
            commandeId={commande.id}
            onDone={(id) => {
              reload();
              setPaiementOuvert(id);
            }}
          />
          <RelanceDialog cible={relance} onClose={() => setRelance(null)} onDone={reload} />
          <PlanifierDialog
            open={planifierOpen}
            onOpenChange={setPlanifierOpen}
            commande={{ id: commande.id, numero: commande.numero, revendeur_nom: commande.revendeur_nom }}
            remplaceId={derniere?.statut === "echouee" || derniere?.statut === "partielle" ? derniere.id : null}
            onDone={reload}
          />
          <ConfirmDialog
            open={etapeOpen}
            onOpenChange={setEtapeOpen}
            title={etape ? tFiche(`etapes.${etape}.title`, { numero: commande.numero }) : ""}
            description={etape ? tFiche(`etapes.${etape}.description`) : ""}
            confirmLabel={etape ? tFiche(`etapes.${etape}.confirm`) : ""}
            onConfirm={async () =>
              message(etape === "confirmer" ? await confirmerDevis(commande.id) : await passerEnPreparation(commande.id))
            }
          />
          <AnnulationDialog open={annulationOpen} onOpenChange={setAnnulationOpen} commande={commande} onDone={reload} />
        </div>
      )}
    </>
  );
}
