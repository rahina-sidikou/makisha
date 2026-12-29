/** Point affiché sur la carte de la tournée. */
export interface PointCarte {
  latitude: number;
  longitude: number;
  libelle: string;
  numero?: number;
  couleur: string;
}

/**
 * Page Leaflet + OpenStreetMap (cahier, 7.1 : pas de Google Maps). Les
 * fonds de carte demandent du réseau ; sans réseau, les points restent
 * placés les uns par rapport aux autres.
 */
export function pageCarte(points: PointCarte[], ici: { latitude: number; longitude: number } | null) {
  const donnees = JSON.stringify({ points, ici }).replace(/</g, "\\u003c");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">
<style>html,body,#carte{height:100%;margin:0}.n{display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:15px;color:#fff;font:700 14px sans-serif;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)}.ici{width:16px;height:16px;border-radius:8px;background:#465FFF;border:3px solid #fff;box-shadow:0 0 0 6px rgba(70,95,255,.25)}</style>
</head><body><div id="carte"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
var d = ${donnees};
var carte = L.map('carte', { zoomControl: true, attributionControl: true });
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(carte);
var bornes = [];
d.points.forEach(function (p) {
  var icone = L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="n" style="background:' + p.couleur + '">' + (p.numero || '') + '</div>' });
  L.marker([p.latitude, p.longitude], { icon: icone }).addTo(carte).bindPopup(p.libelle.replace(/[<>&]/g, ''));
  bornes.push([p.latitude, p.longitude]);
});
if (d.ici) {
  L.marker([d.ici.latitude, d.ici.longitude], { icon: L.divIcon({ className: '', iconSize: [16, 16], iconAnchor: [8, 8], html: '<div class="ici"></div>' }) }).addTo(carte);
  bornes.push([d.ici.latitude, d.ici.longitude]);
}
if (bornes.length > 1) carte.fitBounds(bornes, { padding: [30, 30] });
else if (bornes.length === 1) carte.setView(bornes[0], 15);
else carte.setView([13.5116, 2.1254], 11);
</script></body></html>`;
}
