import {
  coucheTrajet,
  etapesDesVisites,
  iconeCommercial,
  iconeEntrepot,
  iconeGroupe,
  iconeRevendeur,
  regrouper,
  texte,
} from "@/components/shared/carte/couches";
import { NIGER_BOUNDS } from "@/hooks/use-leaflet-map";
import { useTranslations } from "@/i18n";
import type { Entrepot, Position, RevendeurCarte, Visite } from "@/lib/terrain";
import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import {
  COULEUR_ETAT,
  COULEUR_FRAICHEUR,
  type Fraicheur,
  type Selection,
} from "./data";

type Place<T> = T & { latitude: number; longitude: number };

export interface CommercialPlace {
  id: string;
  nom_complet: string;
  latitude: number;
  longitude: number;
  fraicheur: Fraicheur;
  /** Texte de la bulle : « Abdoulaye Issa · il y a 20 minutes ». */
  bulle: string;
}

export interface TrajetAffiche {
  agentId: string;
  positions: Position[];
  visites: Visite[];
}

interface CarteTerrainProps {
  mapRef: (node: HTMLDivElement | null) => void;
  map: L.Map | null;
  commerciaux: CommercialPlace[];
  revendeurs: Place<RevendeurCarte>[];
  entrepots: Place<Entrepot>[];
  passages: Map<string, "confirmee" | "non_confirmee">;
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
  trajet: TrajetAffiche | null;
  /** Change quand les filtres changent : la carte se recadre alors sur les points. */
  cadrage: string;
}

const estSelectionne = (selection: Selection | null, type: Selection["type"], id: string) =>
  selection?.type === type && selection.id === id;

/** La carte Leaflet et ses couches : commerciaux, revendeurs, entrepôts, trajet. */
export function CarteTerrain({
  mapRef,
  map,
  commerciaux,
  revendeurs,
  entrepots,
  passages,
  selection,
  onSelect,
  trajet,
  cadrage,
}: CarteTerrainProps) {
  const t = useTranslations("carte");
  const [zoom, setZoom] = useState<number | null>(null);
  const dernierCadrage = useRef(cadrage);
  const dernierTrajet = useRef<string | null>(null);

  // Les groupes de points se refont à chaque zoom ; un clic dans le vide
  // ferme le résumé.
  useEffect(() => {
    if (!map) return;
    const suivreZoom = () => setZoom(map.getZoom());
    const deselectionner = () => onSelect(null);
    map.on("zoomend", suivreZoom);
    map.on("click", deselectionner);
    return () => {
      map.off("zoomend", suivreZoom);
      map.off("click", deselectionner);
    };
  }, [map, onSelect]);

  // Revendeurs, regroupés quand la carte est dézoomée.
  useEffect(() => {
    if (!map) return;
    const couche = L.layerGroup();

    for (const groupe of regrouper(map, revendeurs)) {
      if (groupe.elements.length > 1) {
        const limites = L.latLngBounds(
          groupe.elements.map((r) => [r.latitude, r.longitude] as [number, number]),
        );
        L.marker(groupe.centre, { icon: iconeGroupe(groupe.elements.length) })
          .bindTooltip(texte(t("groupe", { count: groupe.elements.length })))
          .on("click", () => map.fitBounds(limites, { padding: [60, 60], maxZoom: 14 }))
          .addTo(couche);
        continue;
      }

      const revendeur = groupe.elements[0];
      L.marker([revendeur.latitude, revendeur.longitude], {
        icon: iconeRevendeur(
          COULEUR_ETAT[revendeur.etat],
          passages.get(revendeur.id) ?? null,
          estSelectionne(selection, "revendeur", revendeur.id),
        ),
        keyboard: false,
      })
        .bindTooltip(texte(revendeur.nom))
        .on("click", () => onSelect({ type: "revendeur", id: revendeur.id }))
        .addTo(couche);
    }

    couche.addTo(map);
    return () => {
      couche.remove();
    };
    // `zoom` : regrouper de nouveau après chaque zoom.
  }, [map, zoom, revendeurs, passages, selection, onSelect, t]);

  // Commerciaux : toujours au-dessus des revendeurs.
  useEffect(() => {
    if (!map) return;
    const couche = L.layerGroup();
    for (const commercial of commerciaux) {
      L.marker([commercial.latitude, commercial.longitude], {
        icon: iconeCommercial(
          commercial.nom_complet,
          COULEUR_FRAICHEUR[commercial.fraicheur],
          estSelectionne(selection, "commercial", commercial.id),
        ),
        zIndexOffset: 1000,
        keyboard: false,
      })
        .bindTooltip(texte(commercial.bulle))
        .on("click", () => onSelect({ type: "commercial", id: commercial.id }))
        .addTo(couche);
    }
    couche.addTo(map);
    return () => {
      couche.remove();
    };
  }, [map, commerciaux, selection, onSelect]);

  useEffect(() => {
    if (!map) return;
    const couche = L.layerGroup();
    for (const entrepot of entrepots) {
      L.marker([entrepot.latitude, entrepot.longitude], {
        icon: iconeEntrepot(estSelectionne(selection, "entrepot", entrepot.id)),
        keyboard: false,
      })
        .bindTooltip(texte(entrepot.nom))
        .on("click", () => onSelect({ type: "entrepot", id: entrepot.id }))
        .addTo(couche);
    }
    couche.addTo(map);
    return () => {
      couche.remove();
    };
  }, [map, entrepots, selection, onSelect]);

  // Trajet du jour d'un commercial, cadré la première fois qu'il s'affiche.
  useEffect(() => {
    if (!map || !trajet) {
      // Trajet masqué : le prochain sera de nouveau cadré.
      dernierTrajet.current = null;
      return;
    }
    const couche = coucheTrajet(trajet.positions, etapesDesVisites(trajet.visites), {
      depart: t("trajet.depart"),
      arrivee: t("trajet.dernierePosition"),
    }).addTo(map);

    if (dernierTrajet.current !== trajet.agentId && couche.getLayers().length > 0) {
      map.fitBounds(couche.getBounds(), { padding: [50, 50], maxZoom: 15 });
    }
    dernierTrajet.current = trajet.agentId;
    return () => {
      couche.remove();
    };
  }, [map, trajet, t]);

  // Nouveaux filtres : on recadre sur ce qui reste affiché.
  useEffect(() => {
    if (!map || dernierCadrage.current === cadrage) return;
    dernierCadrage.current = cadrage;

    const points = [...commerciaux, ...revendeurs, ...entrepots].map(
      (point) => [point.latitude, point.longitude] as [number, number],
    );
    map.fitBounds(points.length > 0 ? L.latLngBounds(points) : NIGER_BOUNDS, {
      padding: [50, 50],
      maxZoom: 13,
    });
  }, [map, cadrage, commerciaux, revendeurs, entrepots]);

  return (
    <div
      ref={mapRef}
      role="region"
      aria-label={t("mapLabel")}
      className="isolate z-0 size-full bg-gray-100 dark:bg-gray-900"
    />
  );
}
