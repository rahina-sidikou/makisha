import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { commandePath, recuPath, revendeurPath } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { chargerPaiement, confirmerPaiement, imputerPaiement, rejeterPaiement } from "@/lib/paiements";
import { formatDate, formatDateHeure, formatMontant, formatTelephone } from "@/utils/format";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { StatutPaiementBadge } from "./badges";

// Aucun encaissement choisi : rien à lire.
const chargerChoisi = (id: string) => (id ? chargerPaiement(id) : Promise.resolve(null));

interface PaiementPanneauProps {
  paiementId: string | null;
  onClose: () => void;
  onChanged: () => void;
}

/** Un encaissement : montant, preuve, répartition, et le confirmer ou le rejeter. */
export function PaiementPanneau({ paiementId, onClose, onChanged }: PaiementPanneauProps) {
  return (
    <Sheet open={paiementId !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto">
        {paiementId && <Contenu paiementId={paiementId} onChanged={onChanged} />}
      </SheetContent>
    </Sheet>
  );
}

function Contenu({ paiementId, onChanged }: { paiementId: string; onChanged: () => void }) {
  const t = useTranslations("paiements.panneau");
  const tRoot = useTranslations("paiements");
  const { data, failed, loading, reload } = useRemoteData(chargerChoisi, paiementId);
  const [action, setAction] = useState<"confirmer" | "rejeter" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  if (loading) return <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />;
  if (failed) return <LoadFailure onRetry={reload} />;
  if (!data) return <p className="text-sm text-gray-500 dark:text-gray-400">{t("introuvable")}</p>;

  const { paiement: p, repartition, photo } = data;
  const apres = () => {
    reload();
    onChanged();
  };
  const repartir = async () => {
    setErreur(null);
    const resultat = await imputerPaiement(p.id);
    if (resultat.echec) {
      setErreur(resultat.echec.cle === "regle" ? resultat.echec.message : tRoot("echecs.refuse"));
      return;
    }
    if (resultat.reparti === 0) {
      setErreur(t("rienARepartir"));
      return;
    }
    apres();
  };

  return (
    <div className="grid gap-6">
      <SheetHeader className="p-0">
        <SheetTitle className="flex flex-wrap items-center gap-2">
          {t("titre", { numero: p.numero ?? "—" })}
          <StatutPaiementBadge statut={p.statut} />
        </SheetTitle>
        <SheetDescription>
          <Link to={revendeurPath(p.revendeur_id)} className="hover:text-brand-500">
            {p.revendeur_nom}
          </Link>
          {p.zone_nom && ` · ${p.zone_nom}`}
        </SheetDescription>
      </SheetHeader>

      <p className="text-2xl font-semibold text-gray-800 tabular-nums dark:text-white/90">{formatMontant(p.montant)}</p>

      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Info label={t("mode")}>{p.mode_libelle}</Info>
        <Info label={t("reference")}>{p.reference_transaction ?? "—"}</Info>
        <Info label={t("encaisse")}>
          {p.par_commercial ? p.encaisse_par_nom : t("bureau")}
          <span className="block text-xs text-gray-500 dark:text-gray-400">{formatDateHeure(p.encaisse_le)}</span>
        </Info>
        {p.telephone_payeur && <Info label={t("telephone")}>{formatTelephone(p.telephone_payeur)}</Info>}
        {p.valide_le && (
          <Info label={p.statut === "rejete" ? t("rejetePar") : t("confirmePar")}>
            {p.valide_par_nom ?? "—"}
            <span className="block text-xs text-gray-500 dark:text-gray-400">{formatDateHeure(p.valide_le)}</span>
          </Info>
        )}
      </dl>

      {p.statut === "rejete" && p.motif_rejet && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{t("motifRejet", { motif: p.motif_rejet })}</AlertDescription>
        </Alert>
      )}
      {p.notes && <p className="text-sm text-gray-600 dark:text-gray-400">{p.notes}</p>}

      {(photo || (p.par_commercial && p.mode_type !== "especes")) && (
        <section className="grid gap-2">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("photo")}</h3>
          {photo ? (
            <a href={photo} target="_blank" rel="noreferrer">
              <img src={photo} alt={t("photoAlt")} className="max-h-72 w-full rounded-lg border border-gray-200 object-contain dark:border-gray-800" />
            </a>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("sansPhoto")}</p>
          )}
        </section>
      )}

      <section>
        <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t(p.statut === "rejete" ? "repartitionRejete" : "repartition")}</h3>
        {repartition.length === 0 ? (
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t("aucuneRepartition")}</p>
        ) : (
          <ul className="mt-1 divide-y divide-gray-100 text-sm dark:divide-gray-800">
            {repartition.map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-3 py-2">
                <span>
                  <Link to={commandePath(r.commande_id)} className="text-brand-500 hover:text-brand-600">
                    {r.commande_numero}
                  </Link>
                  <span className="text-xs text-gray-500 dark:text-gray-400"> · {formatDate(r.date_commande)}</span>
                </span>
                <span className="font-medium tabular-nums">{formatMontant(r.montant)}</span>
              </li>
            ))}
          </ul>
        )}
        {p.non_reparti > 0 && p.statut !== "rejete" && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-2 text-sm dark:bg-white/[0.03]">
            <span className="text-gray-700 dark:text-gray-300">{t("nonReparti", { montant: formatMontant(p.non_reparti) })}</span>
            <Button type="button" size="sm" variant="outline" onClick={() => void repartir()}>
              {t("repartir")}
            </Button>
          </div>
        )}
      </section>

      {erreur && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
        {p.statut === "en_attente" && (
          <>
            <Button type="button" size="sm" onClick={() => setAction("confirmer")}>
              {t("confirmer")}
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setAction("rejeter")}>
              {t("rejeter")}
            </Button>
          </>
        )}
        <Button size="sm" variant="outline" nativeButton={false} render={<a href={recuPath(p.id)} target="_blank" rel="noreferrer" />}>
          {t("recu")}
        </Button>
      </div>

      <ConfirmDialog
        open={action === "confirmer"}
        onOpenChange={(open) => !open && setAction(null)}
        title={t("confirmerTitre", { montant: formatMontant(p.montant) })}
        description={t(p.mode_type === "especes" ? "confirmerEspeces" : "confirmerTransaction", {
          reference: p.reference_transaction ?? "—",
        })}
        confirmLabel={t("confirmer")}
        onConfirm={async () => {
          const echec = await confirmerPaiement(p.id);
          if (echec) return echec.cle === "regle" ? echec.message : tRoot("echecs.refuse");
          apres();
          return null;
        }}
      />
      <RejetDialog
        open={action === "rejeter"}
        onOpenChange={(open) => !open && setAction(null)}
        onRejeter={async (motif) => {
          const echec = await rejeterPaiement(p.id, motif);
          if (echec) return echec.cle === "regle" ? echec.message : tRoot("echecs.refuse");
          apres();
          return null;
        }}
      />
    </div>
  );
}

function RejetDialog({
  open,
  onOpenChange,
  onRejeter,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRejeter: (motif: string) => Promise<string | null>;
}) {
  const t = useTranslations("paiements.rejet");
  const tCommon = useTranslations("common");
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(suivant) => {
        if (!suivant) {
          setMotif("");
          setErreur(null);
        }
        onOpenChange(suivant);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("titre")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("motif")}</FieldLabel>
          <Textarea value={motif} onChange={(event) => setMotif(event.target.value)} rows={3} placeholder={t("motifExemple")} />
        </Field>
        {erreur && (
          <Alert variant="destructive">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={enCours}>
            {tCommon("cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={enCours || motif.trim().length < 3}
            onClick={() => {
              setEnCours(true);
              void onRejeter(motif.trim()).then((message) => {
                setEnCours(false);
                if (message) setErreur(message);
                else onOpenChange(false);
              });
            }}
          >
            {t("bouton")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-gray-500 dark:text-gray-400">{label}</dt>
      <dd className="mt-0.5 text-gray-800 [overflow-wrap:anywhere] dark:text-white/90">{children}</dd>
    </div>
  );
}
