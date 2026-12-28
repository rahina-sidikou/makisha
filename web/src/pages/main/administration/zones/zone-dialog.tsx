import { COULEURS, iconeRevendeur } from "@/components/shared/carte/couches";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useLeafletMap } from "@/hooks/use-leaflet-map";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { ajouterZone, modifierZone, type Echec, type Zone } from "@/lib/administration";
import L from "leaflet";
import { useEffect, useState } from "react";

export type EditionZone =
  /** `centre` : la zone parente placée la plus proche, pour ouvrir la carte au bon endroit. */
  | { type: "modifier"; zone: Zone; centre: { latitude: number; longitude: number } | null }
  | { type: "ajouter"; parent: Zone };

interface ZoneDialogProps {
  edition: EditionZone | null;
  onClose: () => void;
  onDone: () => void;
}

/** Ajouter une commune ou un quartier ; renommer et placer une zone sur la carte. */
export function ZoneDialog({ edition, onClose, onDone }: ZoneDialogProps) {
  return (
    <Dialog open={edition !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {edition && <Formulaire key={edition.type === "modifier" ? edition.zone.id : `+${edition.parent.id}`} edition={edition} onClose={onClose} onDone={onDone} />}
      </DialogContent>
    </Dialog>
  );
}

type Point = { latitude: number; longitude: number };

function Formulaire({ edition, onClose, onDone }: { edition: EditionZone; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("administration.zones");
  const tNiveaux = useTranslations("administration.zones.niveaux");
  const tCommon = useTranslations("common");
  const zone = edition.type === "modifier" ? edition.zone : null;
  const niveauNouveau = edition.type === "ajouter" ? (edition.parent.niveau === "departement" ? "commune" : "quartier") : null;
  const [nom, setNom] = useState(zone?.nom ?? "");
  const [point, setPoint] = useState<Point | null>(
    zone && zone.latitude !== null && zone.longitude !== null ? { latitude: zone.latitude, longitude: zone.longitude } : null,
  );
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const { ref, map } = useLeafletMap();

  // Un clic sur la carte place la zone ; la carte s'ouvre sur sa position,
  // sinon sur celle de la zone qui la contient.
  const centre = edition.type === "modifier" ? edition.centre : null;
  const latitude = zone?.latitude ?? null;
  const longitude = zone?.longitude ?? null;
  useEffect(() => {
    if (!map || !zone) return;
    if (latitude !== null && longitude !== null) map.setView([latitude, longitude], 11);
    else if (centre) map.setView([centre.latitude, centre.longitude], 8);
    const placer = (event: L.LeafletMouseEvent) => setPoint({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    map.on("click", placer);
    return () => {
      map.off("click", placer);
    };
  }, [map, zone, latitude, longitude, centre]);

  useEffect(() => {
    if (!map || !point) return;
    const repere = L.marker([point.latitude, point.longitude], { icon: iconeRevendeur(COULEURS.normal, null, true), draggable: true })
      .on("dragend", () => {
        const { lat, lng } = repere.getLatLng();
        setPoint({ latitude: lat, longitude: lng });
      })
      .addTo(map);
    return () => {
      repere.remove();
    };
  }, [map, point]);

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const resultat: Echec | null =
      edition.type === "ajouter"
        ? await ajouterZone(edition.parent.id, niveauNouveau === "commune" ? "commune" : "quartier", nom)
        : await modifierZone(edition.zone.id, { nom, latitude: point?.latitude ?? null, longitude: point?.longitude ?? null });
    setEnCours(false);
    if (resultat) {
      setErreur(resultat.cle === "regle" ? resultat.message : t("refuse"));
      return;
    }
    onDone();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>
          {edition.type === "ajouter"
            ? t(niveauNouveau === "commune" ? "ajouterCommuneDans" : "ajouterQuartierDans", { nom: edition.parent.nom })
            : t("modifierTitre", { nom: edition.zone.nom })}
        </DialogTitle>
        <DialogDescription>
          {edition.type === "ajouter" ? t("ajouterAide") : t("modifierAide", { niveau: tNiveaux(edition.zone.niveau).toLowerCase() })}
        </DialogDescription>
      </DialogHeader>

      <Field>
        <FieldLabel className="mb-1.5 block">{t("nom")}</FieldLabel>
        <Input value={nom} onChange={(e) => setNom(e.target.value)} autoFocus />
      </Field>

      {zone && (
        <>
          <div
            ref={ref}
            role="region"
            aria-label={t("carte")}
            className="isolate z-0 h-72 w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-500 dark:text-gray-400">
            <span>
              {point ? t("coordonnees", { latitude: point.latitude.toFixed(4), longitude: point.longitude.toFixed(4) }) : t("sansPosition")}
            </span>
            {point && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setPoint(null)}>
                {t("effacerPosition")}
              </Button>
            )}
          </div>
        </>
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
        <Button type="button" onClick={() => void enregistrer()} disabled={enCours || nom.trim() === ""}>
          {tCommon("saveChanges")}
        </Button>
      </DialogFooter>
    </div>
  );
}
