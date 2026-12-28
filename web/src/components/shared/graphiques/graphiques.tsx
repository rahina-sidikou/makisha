import { useTheme } from "@/contexts/theme-context";
import { formatMontant } from "@/utils/format";
import type { ApexOptions } from "apexcharts";
import Chart from "react-apexcharts";

/**
 * Graphiques de la vue d'ensemble (ApexCharts, fourni avec le template).
 * Ce fichier est chargé à part : il ne pèse pas sur les autres pages.
 */

const BRAND = "#465fff";
const POLICE = "Outfit, sans-serif";

// « 1,5 M », « 850 k » : assez court pour un axe.
const compact = new Intl.NumberFormat("fr-FR", { notation: "compact", maximumFractionDigits: 1 });

function useCouleurs() {
  const sombre = useTheme().theme === "dark";
  return {
    texte: sombre ? "#98a2b3" : "#667085",
    grille: sombre ? "#1d2939" : "#e4e7ec",
    fond: sombre ? "#1d2939" : "#f2f4f7",
    mode: sombre ? ("dark" as const) : ("light" as const),
  };
}

const base = (couleurs: ReturnType<typeof useCouleurs>): ApexOptions => ({
  chart: { fontFamily: POLICE, toolbar: { show: false }, zoom: { enabled: false }, background: "transparent" },
  theme: { mode: couleurs.mode },
  colors: [BRAND],
  dataLabels: { enabled: false },
  grid: { borderColor: couleurs.grille, strokeDashArray: 4 },
  legend: { show: false },
  tooltip: { theme: couleurs.mode, y: { formatter: (v: number) => formatMontant(v) } },
});

/** Ventes au fil des jours (ou des mois). */
export function CourbeVentes({ libelles, valeurs, nom }: { libelles: string[]; valeurs: number[]; nom: string }) {
  const couleurs = useCouleurs();
  const options: ApexOptions = {
    ...base(couleurs),
    stroke: { curve: "monotoneCubic", width: 2 },
    fill: { type: "gradient", gradient: { opacityFrom: 0.45, opacityTo: 0 } },
    markers: { size: libelles.length <= 1 ? 5 : 0 },
    xaxis: {
      categories: libelles,
      axisBorder: { show: false },
      axisTicks: { show: false },
      tickAmount: Math.min(libelles.length, 8),
      labels: { style: { colors: couleurs.texte }, rotate: 0, hideOverlappingLabels: true },
    },
    yaxis: { labels: { style: { colors: couleurs.texte }, formatter: (v: number) => compact.format(v) } },
  };
  return <Chart type="area" height={280} options={options} series={[{ name: nom, data: valeurs }]} />;
}

/** Barres horizontales : produits, régions. */
export function Barres({ libelles, valeurs, nom }: { libelles: string[]; valeurs: number[]; nom: string }) {
  const couleurs = useCouleurs();
  const options: ApexOptions = {
    ...base(couleurs),
    plotOptions: { bar: { horizontal: true, borderRadius: 4, barHeight: "60%" } },
    xaxis: {
      categories: libelles,
      labels: { style: { colors: couleurs.texte }, formatter: (v: string) => compact.format(Number(v)) },
    },
    yaxis: { labels: { style: { colors: couleurs.texte }, maxWidth: 180 } },
  };
  return (
    <Chart type="bar" height={Math.max(160, libelles.length * 38 + 50)} options={options} series={[{ name: nom, data: valeurs }]} />
  );
}

/** Jauge : avancement de l'objectif du mois. */
export function JaugeObjectif({ pourcentage, libelle }: { pourcentage: number; libelle: string }) {
  const couleurs = useCouleurs();
  const options: ApexOptions = {
    chart: { fontFamily: POLICE, sparkline: { enabled: true } },
    colors: [BRAND],
    plotOptions: {
      radialBar: {
        startAngle: -90,
        endAngle: 90,
        hollow: { size: "70%" },
        track: { background: couleurs.fond, strokeWidth: "100%" },
        dataLabels: {
          name: { show: false },
          value: {
            offsetY: -10,
            fontSize: "32px",
            fontWeight: 600,
            color: couleurs.mode === "dark" ? "#ffffffe6" : "#1d2939",
            formatter: () => `${Math.round(pourcentage)} %`,
          },
        },
      },
    },
    stroke: { lineCap: "round" },
    labels: [libelle],
  };
  return <Chart type="radialBar" height={260} options={options} series={[Math.min(100, pourcentage)]} />;
}
