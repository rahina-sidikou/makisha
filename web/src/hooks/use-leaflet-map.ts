import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useState } from "react";

/** Le Niger entier tient dans ce cadre. */
export const NIGER_BOUNDS = L.latLngBounds([11.6, 0.1], [23.6, 16.1]);

/**
 * Carte Leaflet sur fond OpenStreetMap. On pose `ref` sur un bloc qui a une
 * hauteur ; `map` vaut null tant que la carte n'est pas prête.
 */
export function useLeafletMap() {
  const [conteneur, setConteneur] = useState<HTMLDivElement | null>(null);
  const [map, setMap] = useState<L.Map | null>(null);

  useEffect(() => {
    if (!conteneur) return;

    const instance = L.map(conteneur, { zoomSnap: 0.5, minZoom: 5 });
    instance.fitBounds(NIGER_BOUNDS);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);

    // La carte suit la taille de son bloc (menu replié, fenêtre redimensionnée).
    const observer = new ResizeObserver(() => instance.invalidateSize());
    observer.observe(conteneur);

    // La carte est un système extérieur à React : on la publie une fois créée.
    // oxlint-disable-next-line react/set-state-in-effect
    setMap(instance);
    return () => {
      observer.disconnect();
      instance.remove();
      setMap(null);
    };
  }, [conteneur]);

  return { ref: setConteneur, map };
}
