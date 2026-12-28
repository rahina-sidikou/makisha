import { LoadFailure } from "@/components/shared/load-failure";
import { OptionSelect } from "@/components/shared/option-select";
import { PageMeta } from "@/components/shared/page-meta";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { paths } from "@/config/paths";
import { useCurrentUser } from "@/contexts";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { FilterIcon } from "@/icons";
import { aujourdhuiNiamey } from "@/lib/terrain";
import { chargerFiltresVueEnsemble, chargerVueEnsemble, cleFiltres, type VueEnsemble } from "@/lib/vue-ensemble";
import { formatMontant, formatMois } from "@/utils/format";
import { format, parseISO } from "date-fns";
import { fr } from "date-fns/locale";
import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router";
import { ChiffresCles } from "./chiffres-cles";
import { AlertesCritiques, AValider, Classement, DernieresCommandes, Terrain } from "./listes";

// Les graphiques pèsent lourd : ils se chargent à part.
const CourbeVentes = lazy(() => import("@/components/shared/graphiques/graphiques").then((m) => ({ default: m.CourbeVentes })));
const Barres = lazy(() => import("@/components/shared/graphiques/graphiques").then((m) => ({ default: m.Barres })));
const JaugeObjectif = lazy(() => import("@/components/shared/graphiques/graphiques").then((m) => ({ default: m.JaugeObjectif })));

const TOUS = "";
const RAFRAICHISSEMENT_MS = 60_000;

type Periode = "aujourdhui" | "semaine" | "mois" | "choix";
const PERIODES: readonly Periode[] = ["aujourdhui", "semaine", "mois", "choix"];

const decaler = (jour: string, jours: number) => {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
};

/** Vue d'ensemble (cahier, 4.4) : comment se passe la journée, en un coup d'œil. */
export default function HomePage() {
  const t = useTranslations("home");
  const user = useCurrentUser();
  const [aujourdhui] = useState(aujourdhuiNiamey);
  const [periode, setPeriode] = useState<Periode>("aujourdhui");
  const [choix, setChoix] = useState({ debut: decaler(aujourdhui, -29), fin: aujourdhui });
  const [region, setRegion] = useState(TOUS);
  const [superviseur, setSuperviseur] = useState(TOUS);
  const listes = useRemoteData(chargerFiltresVueEnsemble, null);

  const { debut, fin } =
    periode === "aujourdhui"
      ? { debut: aujourdhui, fin: aujourdhui }
      : periode === "semaine"
        ? { debut: decaler(aujourdhui, -6), fin: aujourdhui }
        : periode === "mois"
          ? { debut: `${aujourdhui.slice(0, 8)}01`, fin: aujourdhui }
          : choix;
  const valide = debut !== "" && fin !== "" && debut <= fin;
  const cle = cleFiltres({ debut, fin, region, superviseur });
  const { data, failed, loading, reload } = useRemoteData(chargerVueEnsemble, valide ? cle : "");
  const actifs = [region, superviseur].filter((v) => v !== TOUS).length;

  // Les chiffres se relisent tout seuls, comme la cloche.
  useEffect(() => {
    const minuterie = window.setInterval(reload, RAFRAICHISSEMENT_MS);
    return () => window.clearInterval(minuterie);
  }, [reload]);

  return (
    <>
      <PageMeta title={t("title")} />

      <div className="mb-6 flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <h1 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">{t("bonjour", { name: user.nomComplet })}</h1>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t("comparaison")}</p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
          <OptionSelect
            value={periode}
            onChange={(v) => setPeriode(v as Periode)}
            aria-label={t("periodes.label")}
            className="w-full sm:w-48"
            options={PERIODES.map((p) => ({ value: p, label: t(`periodes.${p}`) }))}
          />
          {periode === "choix" && (
            <div className="flex items-center gap-2">
              <Input type="date" aria-label={t("du")} value={choix.debut} max={aujourdhui} onChange={(e) => setChoix({ ...choix, debut: e.target.value })} />
              <span className="text-sm text-gray-500">{t("au")}</span>
              <Input type="date" aria-label={t("au")} value={choix.fin} max={aujourdhui} onChange={(e) => setChoix({ ...choix, fin: e.target.value })} />
            </div>
          )}
          <Popover>
            <PopoverTrigger render={<Button type="button" variant="outline" />}>
              <FilterIcon />
              {t("filtres")}
              {actifs > 0 && (
                <span className="flex size-5 items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">{actifs}</span>
              )}
            </PopoverTrigger>
            <PopoverContent align="end" className="grid w-72 gap-4 p-4">
              <OptionSelect
                value={region}
                onChange={setRegion}
                aria-label={t("region")}
                options={[{ value: TOUS, label: t("toutesRegions") }, ...(listes.data?.regions ?? []).map((r) => ({ value: r.id, label: r.nom }))]}
              />
              <OptionSelect
                value={superviseur}
                onChange={setSuperviseur}
                aria-label={t("superviseur")}
                options={[
                  { value: TOUS, label: t("tousSuperviseurs") },
                  ...(listes.data?.superviseurs ?? []).map((s) => ({ value: s.id, label: s.nom_complet })),
                ]}
              />
              {actifs > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setRegion(TOUS);
                    setSuperviseur(TOUS);
                  }}
                >
                  {t("effacer")}
                </Button>
              )}
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {!valide ? (
        <p className="text-sm text-red-600 dark:text-red-400">{t("periodeInvalide")}</p>
      ) : loading ? (
        <div aria-busy="true" className="grid gap-6">
          <Skeleton className="h-48 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-80 rounded-xl bg-gray-200 dark:bg-gray-800" />
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <Contenu vue={data} />
      )}
    </>
  );
}

function Contenu({ vue }: { vue: VueEnsemble }) {
  const t = useTranslations("home");
  const graphique = <Skeleton className="h-64 rounded-xl bg-gray-100 dark:bg-gray-800" />;

  // Plus de deux mois : un point par mois, sinon un point par jour.
  const parMois = vue.serie.length > 62;
  const points = parMois
    ? [...vue.serie.reduce((m, p) => m.set(p.jour.slice(0, 7), (m.get(p.jour.slice(0, 7)) ?? 0) + p.ca), new Map<string, number>())].map(
        ([mois, ca]) => ({ libelle: formatMois(`${mois}-01`), ca }),
      )
    : vue.serie.map((p) => ({ libelle: format(parseISO(p.jour), "d MMM", { locale: fr }), ca: p.ca }));
  const { objectif, realise } = vue.objectif;

  return (
    <div className="grid grid-cols-1 gap-6">
      <ChiffresCles vue={vue} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardTitle className="mb-0">{t(parMois ? "graphiques.ventesMois" : "graphiques.ventes")}</CardTitle>
          <Suspense fallback={graphique}>
            <CourbeVentes libelles={points.map((p) => p.libelle)} valeurs={points.map((p) => p.ca)} nom={t("graphiques.ca")} />
          </Suspense>
        </Card>
        <Card>
          <CardTitle className="mb-0">{t("graphiques.objectif", { mois: formatMois(vue.objectif.mois) })}</CardTitle>
          {objectif > 0 ? (
            <>
              <Suspense fallback={graphique}>
                <JaugeObjectif pourcentage={(realise / objectif) * 100} libelle={t("graphiques.objectif", { mois: "" })} />
              </Suspense>
              <p className="-mt-16 text-center text-sm text-gray-600 dark:text-gray-400">
                {t("graphiques.realise", { realise: formatMontant(realise), objectif: formatMontant(objectif) })}
              </p>
            </>
          ) : (
            <p className="py-8 text-sm text-gray-500 dark:text-gray-400">
              {t("graphiques.sansObjectif")}{" "}
              <Link to={paths.commerciaux} className="text-brand-500 hover:text-brand-600">
                {t("graphiques.fixerObjectifs")}
              </Link>
            </p>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardTitle className="mb-0">{t("graphiques.produits")}</CardTitle>
          {vue.produits.length === 0 ? (
            <p className="py-8 text-sm text-gray-500 dark:text-gray-400">{t("graphiques.aucuneVente")}</p>
          ) : (
            <Suspense fallback={graphique}>
              <Barres libelles={vue.produits.map((p) => p.nom)} valeurs={vue.produits.map((p) => p.ca)} nom={t("graphiques.ca")} />
            </Suspense>
          )}
        </Card>
        <Card>
          <CardTitle className="mb-0">{t("graphiques.regions")}</CardTitle>
          {vue.regions.length === 0 ? (
            <p className="py-8 text-sm text-gray-500 dark:text-gray-400">{t("graphiques.aucuneVente")}</p>
          ) : (
            <Suspense fallback={graphique}>
              <Barres
                libelles={vue.regions.map((r) => r.nom ?? t("graphiques.sansRegion"))}
                valeurs={vue.regions.map((r) => r.ca)}
                nom={t("graphiques.ca")}
              />
            </Suspense>
          )}
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <AValider vue={vue} />
        <AlertesCritiques vue={vue} />
        <Classement vue={vue} />
        <DernieresCommandes vue={vue} />
      </div>

      <Terrain vue={vue} />
    </div>
  );
}
