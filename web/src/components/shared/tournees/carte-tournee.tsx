import { coucheTournee, type ArretCarte, type PointTrajet } from "@/components/shared/carte/couches";
import { useLeafletMap } from "@/hooks/use-leaflet-map";
import { cn } from "@/utils";
import { useEffect } from "react";

interface CarteTourneeProps {
  arrets: ArretCarte[];
  depart: (PointTrajet & { titre: string }) | null;
  className?: string;
}

/** Les arrêts d'une tournée sur la carte, dans l'ordre de passage. */
export function CarteTournee({ arrets, depart, className }: CarteTourneeProps) {
  const { ref, map } = useLeafletMap();

  useEffect(() => {
    if (!map) return;
    const couche = coucheTournee(arrets, depart).addTo(map);
    if (couche.getLayers().length > 0) {
      map.fitBounds(couche.getBounds(), { padding: [40, 40], maxZoom: 14 });
    }
    return () => {
      couche.remove();
    };
  }, [map, arrets, depart]);

  return <div ref={ref} className={cn("h-80 w-full rounded-xl", className)} />;
}
