import { COULEURS, iconeRevendeur } from "@/components/shared/carte/couches";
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
import { useLeafletMap } from "@/hooks/use-leaflet-map";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import { corrigerPosition, type Echec, type Revendeur } from "@/lib/revendeurs";
import L from "leaflet";
import { useEffect, useState } from "react";

interface PositionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revendeur: Revendeur | null;
  onSaved: () => void;
}

/** Placer ou corriger la position de référence d'un point de vente (siège). */
export function PositionDialog({ open, onOpenChange, revendeur, onSaved }: PositionDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {revendeur && (
          <PositionForm
            key={revendeur.id}
            revendeur={revendeur}
            onSaved={onSaved}
            onClose={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type Point = { latitude: number; longitude: number };

function PositionForm({
  revendeur,
  onSaved,
  onClose,
}: {
  revendeur: Revendeur;
  onSaved: () => void;
  onClose: () => void;
}) {
  const t = useTranslations("revendeurs.position");
  const tRoot = useTranslations("revendeurs");
  const tCommon = useTranslations("common");
  const { ref, map } = useLeafletMap();

  const actuelle: Point | null =
    revendeur.latitude !== null && revendeur.longitude !== null
      ? { latitude: revendeur.latitude, longitude: revendeur.longitude }
      : null;
  const [choisie, setChoisie] = useState<Point | null>(actuelle);
  const [echec, setEchec] = useState<Echec | null>(null);
  const [enCours, setEnCours] = useState(false);

  // À l'ouverture, la carte se centre sur la position connue ; un clic place
  // le point de vente.
  const { latitude, longitude } = revendeur;
  useEffect(() => {
    if (!map) return;
    if (latitude !== null && longitude !== null) map.setView([latitude, longitude], 16);
    const placer = (event: L.LeafletMouseEvent) =>
      setChoisie({ latitude: event.latlng.lat, longitude: event.latlng.lng });
    map.on("click", placer);
    return () => {
      map.off("click", placer);
    };
  }, [map, latitude, longitude]);

  // Le repère suit le choix ; on peut aussi le faire glisser.
  useEffect(() => {
    if (!map || !choisie) return;
    const repere = L.marker([choisie.latitude, choisie.longitude], {
      icon: iconeRevendeur(COULEURS.normal, null, true),
      draggable: true,
    })
      .on("dragend", () => {
        const { lat, lng } = repere.getLatLng();
        setChoisie({ latitude: lat, longitude: lng });
      })
      .addTo(map);
    return () => {
      repere.remove();
    };
  }, [map, choisie]);

  const enregistrer = async () => {
    if (!choisie) return;
    setEnCours(true);
    setEchec(null);
    const result = await corrigerPosition(revendeur.id, choisie.latitude, choisie.longitude);
    setEnCours(false);
    if (result) {
      setEchec(result);
      return;
    }
    onSaved();
    onClose();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("title", { nom: revendeur.nom })}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>

      <div
        ref={ref}
        role="region"
        aria-label={t("carte")}
        className="isolate z-0 h-80 w-full overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800"
      />

      <p className="text-sm text-gray-500 dark:text-gray-400">
        {choisie
          ? t("coordonnees", {
              latitude: choisie.latitude.toFixed(5),
              longitude: choisie.longitude.toFixed(5),
            })
          : t("aucune")}
      </p>

      {echec && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`)}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={enCours}>
          {tCommon("cancel")}
        </Button>
        <Button
          type="button"
          onClick={() => void enregistrer()}
          disabled={enCours || !choisie || (choisie.latitude === actuelle?.latitude && choisie.longitude === actuelle?.longitude)}
        >
          {t("enregistrer")}
        </Button>
      </DialogFooter>
    </div>
  );
}
