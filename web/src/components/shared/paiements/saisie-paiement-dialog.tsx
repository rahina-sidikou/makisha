import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { SearchInput } from "@/components/shared/search-input";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import {
  chargerCommandesAPayer,
  chargerSaisiePaiement,
  enregistrerPaiement,
  type CommandeAPayer,
  type ModePaiement,
  type RevendeurPayeur,
} from "@/lib/paiements";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatDate, formatMontant, formatTelephone } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";

interface SaisiePaiementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Depuis une fiche : le revendeur, et la commande à solder en premier. */
  revendeurId?: string | null;
  commandeId?: string | null;
  onDone: (id: string) => void;
}

/** Paiement reçu au bureau : confirmé d'office, réparti sur ce que le revendeur doit (cahier, 3.9). */
export function SaisiePaiementDialog({ open, onOpenChange, ...props }: SaisiePaiementDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        {open && <Chargement {...props} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

type Props = Omit<SaisiePaiementDialogProps, "open" | "onOpenChange"> & { onClose: () => void };

function Chargement(props: Props) {
  const { data, failed, loading, reload } = useRemoteData(chargerSaisiePaiement, null);
  if (loading) return <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />;
  if (failed || !data) return <LoadFailure onRetry={reload} />;
  return (
    <Formulaire
      {...props}
      revendeurs={data.revendeurs}
      modes={data.modes}
      initial={data.revendeurs.find((r) => r.id === props.revendeurId) ?? null}
    />
  );
}

function Formulaire({
  revendeurs,
  modes,
  initial,
  revendeurId,
  commandeId = null,
  onDone,
  onClose,
}: Props & { revendeurs: RevendeurPayeur[]; modes: ModePaiement[]; initial: RevendeurPayeur | null }) {
  const t = useTranslations("paiements.saisie");
  const tRoot = useTranslations("paiements");
  const tCommon = useTranslations("common");
  const [revendeur, setRevendeur] = useState<RevendeurPayeur | null>(initial);
  const [recherche, setRecherche] = useState("");
  const [montant, setMontant] = useState("");
  const [modeCode, setModeCode] = useState(modes.find((m) => m.type === "especes")?.code ?? modes[0]?.code ?? "");
  const [reference, setReference] = useState("");
  const [telephone, setTelephone] = useState(initial?.telephone ?? "");
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const [jour, setJour] = useState(aujourdhui);
  const [notes, setNotes] = useState("");
  // Montants choisis à la main ; vide = sur les plus anciennes.
  const [manuel, setManuel] = useState<Record<string, string> | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const du = useRemoteData(chargerCommandesAPayer, revendeur?.id ?? "");

  const mode = modes.find((m) => m.code === modeCode) ?? null;
  const valeur = Math.round(Number(montant) || 0);
  const commandes: CommandeAPayer[] = du.data ?? [];
  // La commande de la fiche d'abord, puis la plus ancienne échéance.
  const ordre = [...commandes.filter((c) => c.id === commandeId), ...commandes.filter((c) => c.id !== commandeId)];
  let disponible = valeur;
  const auto = Object.fromEntries(
    ordre.map((c) => {
      const part = Math.min(disponible, c.reste_du);
      disponible -= part;
      return [c.id, part];
    }),
  );
  const part = (id: string) => (manuel ? Math.round(Number(manuel[id] ?? 0) || 0) : (auto[id] ?? 0));
  const reparti = ordre.reduce((somme, c) => somme + part(c.id), 0);
  const totalDu = commandes.reduce((somme, c) => somme + c.reste_du, 0);
  const trop = reparti > valeur || ordre.some((c) => part(c.id) > c.reste_du);
  const complet =
    revendeur !== null && valeur > 0 && mode !== null && (!mode.reference_obligatoire || reference.trim() !== "") && !trop;

  const enregistrer = async () => {
    if (!revendeur) return;
    setEnCours(true);
    setErreur(null);
    const resultat = await enregistrerPaiement(
      {
        revendeurId: revendeur.id,
        montant: valeur,
        modeCode,
        reference: mode?.type === "especes" ? "" : reference,
        telephonePayeur: mode?.type === "especes" ? "" : telephone,
        // Aujourd'hui : l'heure exacte ; un autre jour : midi, heure de Niamey.
        encaisseLe: jour === aujourdhui ? "" : `${jour}T12:00:00+01:00`,
        notes,
      },
      manuel || commandeId ? ordre.map((c) => ({ commandeId: c.id, montant: part(c.id) })).filter((r) => r.montant > 0) : null,
    );
    setEnCours(false);
    if (resultat.echec) {
      setErreur(resultat.echec.cle === "regle" ? resultat.echec.message : tRoot("echecs.refuse"));
      return;
    }
    onDone(resultat.id);
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("titre")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>

      {revendeur ? (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-gray-200 p-4 dark:border-gray-800">
          <div>
            <p className="font-medium text-gray-800 dark:text-white/90">{revendeur.nom}</p>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {[revendeur.code, revendeur.zone_nom, formatTelephone(revendeur.telephone)].filter(Boolean).join(" · ")}
            </p>
            <p className="mt-1 text-sm text-gray-700 dark:text-gray-300">
              {du.loading ? "…" : t("doit", { montant: formatMontant(totalDu) })}
            </p>
          </div>
          {!revendeurId && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRevendeur(null);
                setManuel(null);
              }}
            >
              {t("changer")}
            </Button>
          )}
        </div>
      ) : (
        <Field>
          <FieldLabel className="mb-1.5 block">{t("revendeur")}</FieldLabel>
          <SearchInput value={recherche} onChange={setRecherche} placeholder={t("recherche")} />
          <ul className="mt-2 divide-y divide-gray-200 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {revendeurs
              .filter((r) => matchesSearch(recherche, [r.nom, r.code], r.telephone))
              .slice(0, 6)
              .map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setRevendeur(r);
                      setTelephone(r.telephone);
                    }}
                    className="block w-full px-4 py-2.5 text-start hover:bg-gray-50 dark:hover:bg-white/[0.03]"
                  >
                    <span className="block text-sm font-medium text-gray-800 dark:text-white/90">{r.nom}</span>
                    <span className="block text-xs text-gray-500 dark:text-gray-400">{[r.code, r.zone_nom].filter(Boolean).join(" · ")}</span>
                  </button>
                </li>
              ))}
          </ul>
        </Field>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field>
          <FieldLabel className="mb-1.5 block">{t("montant")}</FieldLabel>
          <Input type="number" inputMode="numeric" min={0} value={montant} onChange={(event) => setMontant(event.target.value)} />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("mode")}</FieldLabel>
          <OptionSelect value={modeCode} onChange={setModeCode} options={modes.map((m) => ({ value: m.code, label: m.libelle }))} />
        </Field>
        {mode && mode.type !== "especes" && (
          <>
            <Field>
              <FieldLabel className="mb-1.5 block">{mode.reference_obligatoire ? t("reference") : t("referenceFacultative")}</FieldLabel>
              <Input value={reference} onChange={(event) => setReference(event.target.value)} />
            </Field>
            <Field>
              <FieldLabel className="mb-1.5 block">{t("telephone")}</FieldLabel>
              <Input type="tel" value={telephone} onChange={(event) => setTelephone(event.target.value)} />
            </Field>
          </>
        )}
        <Field>
          <FieldLabel className="mb-1.5 block">{t("date")}</FieldLabel>
          <Input type="date" value={jour} max={aujourdhui} onChange={(event) => setJour(event.target.value)} />
        </Field>
        <Field>
          <FieldLabel className="mb-1.5 block">{t("notes")}</FieldLabel>
          <Input value={notes} onChange={(event) => setNotes(event.target.value)} />
        </Field>
      </div>

      {revendeur && !du.loading && (
        <section className="grid gap-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">{t("repartition")}</h3>
            {manuel ? (
              <button type="button" className="text-xs text-brand-500 hover:text-brand-600" onClick={() => setManuel(null)}>
                {t("automatique")}
              </button>
            ) : (
              <span className="text-xs text-gray-500 dark:text-gray-400">{t(commandeId ? "aideCommande" : "aideAuto")}</span>
            )}
          </div>
          {ordre.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">{t("rienDu")}</p>
          ) : (
            <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
              {ordre.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-3 py-2">
                  <span className="min-w-0 text-sm">
                    <span className="block font-medium text-gray-800 dark:text-white/90">{c.numero}</span>
                    <span className={cn("block text-xs", c.jours_retard > 0 ? "text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400")}>
                      {t("reste", { montant: formatMontant(c.reste_du) })}
                      {c.date_echeance && ` · ${t("echeance", { date: formatDate(c.date_echeance) })}`}
                    </span>
                  </span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={c.reste_du}
                    aria-label={t("partDe", { numero: c.numero })}
                    className="h-9 w-32 text-end"
                    value={manuel ? (manuel[c.id] ?? "0") : String(auto[c.id] ?? 0)}
                    onChange={(event) =>
                      setManuel({
                        ...Object.fromEntries(ordre.map((x) => [x.id, String(part(x.id))])),
                        [c.id]: event.target.value,
                      })
                    }
                  />
                </li>
              ))}
            </ul>
          )}
          {trop ? (
            <p className="text-sm text-red-600 dark:text-red-400">{t("trop")}</p>
          ) : (
            valeur > reparti && <p className="text-sm text-gray-600 dark:text-gray-400">{t("avance", { montant: formatMontant(valeur - reparti) })}</p>
          )}
        </section>
      )}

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
        <Button type="button" onClick={() => void enregistrer()} disabled={enCours || !complet}>
          {t("enregistrer")}
        </Button>
      </DialogFooter>
    </div>
  );
}
