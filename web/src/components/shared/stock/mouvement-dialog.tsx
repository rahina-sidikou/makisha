import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import {
  ArchiveIcon,
  ArrowLeftRightIcon,
  HourglassIcon,
  InboxIcon,
  OctagonAlertIcon,
  TrashBinIcon,
  TruckDeliveryIcon,
} from "@/icons";
import {
  chargerSaisieStock,
  enregistrerMouvement,
  MOUVEMENTS_SAISIS,
  type Emplacement,
  type LigneStock,
  type MouvementSaisi,
} from "@/lib/stock";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { cn } from "@/utils";
import { formatDate, formatQuantite } from "@/utils/format";
import { useState, type ComponentType } from "react";

const icones: Record<MouvementSaisi, ComponentType<{ className?: string }>> = {
  reception: InboxIcon,
  transfert: ArrowLeftRightIcon,
  chargement: TruckDeliveryIcon,
  dechargement: ArchiveIcon,
  perte: TrashBinIcon,
  peremption: HourglassIcon,
};

// D'où part et où arrive chaque mouvement (cahier des charges, section 3.8).
const SOURCES: Record<MouvementSaisi, Emplacement["type"][]> = {
  reception: [],
  transfert: ["entrepot"],
  chargement: ["entrepot"],
  dechargement: ["agent"],
  perte: ["entrepot", "agent"],
  peremption: ["entrepot", "agent"],
};
const DESTINATIONS: Record<MouvementSaisi, Emplacement["type"][]> = {
  reception: ["entrepot"],
  transfert: ["entrepot"],
  chargement: ["agent"],
  dechargement: ["entrepot"],
  perte: [],
  peremption: [],
};

const AUTO = "auto";

interface MouvementDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}

/** Saisir un mouvement de stock : le stock ne se corrige jamais à la main. */
export function MouvementDialog({ open, onOpenChange, onDone }: MouvementDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        {open && <Saisie onDone={onDone} onClose={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function Saisie({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const t = useTranslations("stock.saisie");
  const tTypes = useTranslations("stock.types");
  const tStock = useTranslations("stock");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerSaisieStock, null);

  const [type, setType] = useState<MouvementSaisi>("reception");
  const [sourceId, setSourceId] = useState("");
  const [destinationId, setDestinationId] = useState("");
  const [produitId, setProduitId] = useState("");
  const [lotId, setLotId] = useState(AUTO);
  const [nouveauLot, setNouveauLot] = useState({ numero_lot: "", date_fabrication: "", date_peremption: "", fournisseur: "" });
  const [quantite, setQuantite] = useState("");
  const [motif, setMotif] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [aujourdhui] = useState(aujourdhuiNiamey);

  if (loading) return <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />;
  if (failed || !data) return <LoadFailure onRetry={reload} />;

  const choisirType = (suivant: MouvementSaisi) => {
    setType(suivant);
    setSourceId("");
    setDestinationId("");
    setProduitId("");
    setLotId(AUTO);
    setErreur(null);
  };

  const libelle = (e: Emplacement) =>
    e.type === "agent" ? t(e.actif ? "commercial" : "commercialInactif", { nom: e.nom }) : e.nom;
  // On ne reçoit et on ne charge que vers un endroit actif ; on peut toujours
  // vider un endroit désactivé (par exemple le stock d'un commercial parti).
  // Un entrepôt désactivé est vide : il ne sert plus de point de départ.
  const sources = data.emplacements.filter(
    (e) => SOURCES[type].includes(e.type) && (e.type === "agent" || e.actif),
  );
  // Un seul choix possible (le cas d'un seul entrepôt) : il est pris d'office.
  const sourceEffective = sourceId || (sources.length === 1 ? sources[0].id : "");
  const destinations = data.emplacements.filter(
    (e) => DESTINATIONS[type].includes(e.type) && e.actif && e.id !== sourceEffective,
  );
  const destinationEffective = destinationId || (destinations.length === 1 ? destinations[0].id : "");
  const source = data.emplacements.find((e) => e.id === sourceEffective) ?? null;
  // Le transfert n'a de sens qu'entre deux entrepôts.
  const types = MOUVEMENTS_SAISIS.filter(
    (cle) => cle !== "transfert" || data.emplacements.filter((e) => e.type === "entrepot" && e.actif).length > 1,
  );

  const lignesSource = data.lignes.filter((l) => l.emplacement_id === sourceEffective);
  const produits =
    type === "reception"
      ? data.produits.filter((p) => p.actif)
      : data.produits.filter((p) => lignesSource.some((l) => l.produit_id === p.id && l.quantite > 0));
  const produit = data.produits.find((p) => p.id === produitId) ?? null;
  // Un lot périmé ne part qu'en perte ou en péremption, jamais vers un
  // commercial ou un revendeur (la base applique la même règle).
  const sortieDefinitive = type === "perte" || type === "peremption";
  const utilisable = (l: LigneStock) => sortieDefinitive || l.date_peremption === null || l.date_peremption >= aujourdhui;
  const lotsSource = lignesSource.filter((l) => l.produit_id === produitId && l.lot_id && l.quantite > 0 && utilisable(l));
  const disponible = lignesSource
    .filter((l) => l.produit_id === produitId && (lotId === AUTO ? utilisable(l) : l.lot_id === lotId))
    .reduce((somme, l) => somme + l.quantite, 0);

  const q = Number(quantite.replace(",", "."));
  const quantiteValide = Number.isFinite(q) && q > 0;
  const avecSource = SOURCES[type].length > 0;
  const avecDestination = DESTINATIONS[type].length > 0;
  const lotRecu = type === "reception" && produit?.suivi_par_lot === true;
  const tropPourEntrepot = avecSource && source?.type === "entrepot" && quantiteValide && q > disponible;
  const sousZero = avecSource && source?.type === "agent" && quantiteValide && q > disponible;

  const complet =
    (!avecSource || sourceEffective !== "") &&
    (!avecDestination || destinationEffective !== "") &&
    produitId !== "" &&
    quantiteValide &&
    !tropPourEntrepot &&
    (!lotRecu || nouveauLot.numero_lot.trim() !== "") &&
    (type !== "perte" || motif.trim() !== "");

  const enregistrer = async () => {
    if (!produit) return;
    setEnCours(true);
    setErreur(null);
    const echec = await enregistrerMouvement({
      type,
      produitId,
      quantite: q,
      sourceId: avecSource ? sourceEffective : null,
      destinationId: avecDestination ? destinationEffective : null,
      lotId: !lotRecu && produit.suivi_par_lot && lotId !== AUTO ? lotId : null,
      nouveauLot: lotRecu ? nouveauLot : null,
      motif,
    });
    setEnCours(false);
    if (echec) {
      setErreur(echec.cle === "regle" ? echec.message : tStock(`echecs.${echec.cle}`));
      return;
    }
    onDone();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t("type")}>
        {types.map((cle) => {
          const Icone = icones[cle];
          return (
            <button
              key={cle}
              type="button"
              role="radio"
              aria-checked={type === cle}
              onClick={() => choisirType(cle)}
              className={cn(
                "flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-start transition-colors focus-visible:ring-3 focus-visible:ring-brand-500/20 focus-visible:outline-none",
                type === cle
                  ? "border-brand-500 bg-brand-50 ring-1 ring-brand-500 dark:border-brand-400 dark:bg-brand-500/10 dark:ring-brand-400"
                  : "border-gray-200 hover:border-gray-300 dark:border-gray-800 dark:hover:border-gray-700",
              )}
            >
              <Icone className="mt-0.5 size-4 shrink-0 text-brand-500 dark:text-brand-400" />
              <span>
                <span className="block text-sm font-medium text-gray-800 dark:text-white/90">{tTypes(cle)}</span>
                <span className="block text-xs text-gray-500 dark:text-gray-400">{t(`sens.${cle}`)}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {avecSource && (
          <Field>
            <FieldLabel className="mb-1.5 block">{t("de")}</FieldLabel>
            <OptionSelect
              value={sourceEffective || null}
              onChange={(value) => {
                setSourceId(value);
                setProduitId("");
                setLotId(AUTO);
              }}
              placeholder={t("choisir")}
              options={sources.map((e) => ({ value: e.id, label: libelle(e) }))}
            />
          </Field>
        )}
        {avecDestination && (
          <Field>
            <FieldLabel className="mb-1.5 block">{t("vers")}</FieldLabel>
            <OptionSelect
              value={destinationEffective || null}
              onChange={setDestinationId}
              placeholder={t("choisir")}
              options={destinations.map((e) => ({ value: e.id, label: libelle(e) }))}
            />
          </Field>
        )}
        <Field className={cn(!avecSource || !avecDestination ? "sm:col-span-1" : "sm:col-span-2")}>
          <FieldLabel className="mb-1.5 block">{t("produit")}</FieldLabel>
          <OptionSelect
            value={produitId || null}
            onChange={(value) => {
              setProduitId(value);
              setLotId(AUTO);
            }}
            disabled={avecSource && sourceEffective === ""}
            placeholder={avecSource && sourceEffective === "" ? t("dAbord") : t("choisir")}
            options={produits.map((p) => ({ value: p.id, label: `${p.nom} (${p.code})` }))}
          />
        </Field>
      </div>

      {lotRecu && (
        <div className="grid gap-4 rounded-xl border border-gray-200 p-4 sm:grid-cols-2 dark:border-gray-800">
          <p className="text-sm text-gray-500 sm:col-span-2 dark:text-gray-400">{t("lotRecu")}</p>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("numeroLot")}</FieldLabel>
            <Input
              value={nouveauLot.numero_lot}
              onChange={(event) => setNouveauLot({ ...nouveauLot, numero_lot: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("fournisseur")}</FieldLabel>
            <Input
              value={nouveauLot.fournisseur}
              onChange={(event) => setNouveauLot({ ...nouveauLot, fournisseur: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("fabrication")}</FieldLabel>
            <Input
              type="date"
              value={nouveauLot.date_fabrication}
              onChange={(event) => setNouveauLot({ ...nouveauLot, date_fabrication: event.target.value })}
            />
          </Field>
          <Field>
            <FieldLabel className="mb-1.5 block">{t("peremption")}</FieldLabel>
            <Input
              type="date"
              value={nouveauLot.date_peremption}
              onChange={(event) => setNouveauLot({ ...nouveauLot, date_peremption: event.target.value })}
            />
          </Field>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {avecSource && produit?.suivi_par_lot && (
          <Field>
            <FieldLabel className="mb-1.5 block">{t("lot")}</FieldLabel>
            <OptionSelect
              value={lotId}
              onChange={setLotId}
              options={[
                { value: AUTO, label: t("lotAuto") },
                ...lotsSource.map((l) => ({
                  value: l.lot_id ?? "",
                  label: t("lotOption", {
                    numero: l.numero_lot ?? "",
                    quantite: formatQuantite(l.quantite, l.unite),
                    date: l.date_peremption ? formatDate(l.date_peremption) : "—",
                  }),
                })),
              ]}
            />
          </Field>
        )}
        <Field>
          <FieldLabel className="mb-1.5 block">{t("quantite", { unite: produit?.unite ?? "" })}</FieldLabel>
          <Input inputMode="decimal" value={quantite} onChange={(event) => setQuantite(event.target.value)} />
          {avecSource && produit && (
            <p
              className={cn(
                "mt-1.5 text-xs",
                tropPourEntrepot ? "text-red-600 dark:text-red-400" : "text-gray-500 dark:text-gray-400",
              )}
            >
              {t(tropPourEntrepot ? "tropPourEntrepot" : "disponible", {
                quantite: formatQuantite(disponible, produit.unite),
              })}
            </p>
          )}
        </Field>
      </div>

      {sousZero && source && (
        <Alert variant="warning">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {t("sousZero", { nom: source.nom })}
          </AlertDescription>
        </Alert>
      )}

      <Field>
        <FieldLabel className="mb-1.5 block">{t(type === "perte" ? "motifObligatoire" : "motif")}</FieldLabel>
        <Textarea
          value={motif}
          onChange={(event) => setMotif(event.target.value)}
          rows={2}
          placeholder={t(`motifExemple.${type}`)}
        />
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
        <Button type="button" onClick={() => void enregistrer()} disabled={enCours || !complet}>
          {t(`enregistrer.${type}`)}
        </Button>
      </DialogFooter>
    </div>
  );
}
