import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { LoadFailure } from "@/components/shared/load-failure";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { SearchInput } from "@/components/shared/search-input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { ChevronRightIcon, MapIcon, PencilIcon, PlusIcon, TrashBinIcon } from "@/icons";
import { chargerZones, zoneALaCorbeille, type Zone } from "@/lib/administration";
import { cn } from "@/utils";
import { formatNombre } from "@/utils/format";
import { matchesSearch } from "@/utils/search";
import { useState } from "react";
import { ZoneDialog, type EditionZone } from "./zone-dialog";

/** Zones (cahier, 3.1 et 4.14) : l'arbre région → département → commune → quartier. */
export default function ZonesPage() {
  const t = useTranslations("administration.zones");
  const tNiveaux = useTranslations("administration.zones.niveaux");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerZones, null);
  const [ouvertes, setOuvertes] = useState<Set<string>>(() => new Set());
  const [choisie, setChoisie] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [edition, setEdition] = useState<EditionZone | null>(null);
  const [corbeille, setCorbeille] = useState<Zone | null>(null);

  const zones = data ?? [];
  const parId = new Map(zones.map((z) => [z.id, z]));
  const enfants = new Map<string | null, Zone[]>();
  for (const z of zones) enfants.set(z.parent_id, [...(enfants.get(z.parent_id) ?? []), z]);
  const chemin = (z: Zone): Zone[] => {
    const parent = z.parent_id ? parId.get(z.parent_id) : undefined;
    return parent ? [...chemin(parent), z] : [z];
  };
  const zone = choisie ? (parId.get(choisie) ?? null) : null;
  const trouvees = recherche.trim() ? zones.filter((z) => matchesSearch(recherche, [z.nom, z.code])).slice(0, 30) : [];

  const basculer = (id: string) => {
    const suivant = new Set(ouvertes);
    if (suivant.has(id)) suivant.delete(id);
    else suivant.add(id);
    setOuvertes(suivant);
  };
  const choisir = (z: Zone) => {
    setChoisie(z.id);
    // On déplie le chemin jusqu'à la zone.
    setOuvertes(new Set([...ouvertes, ...chemin(z).slice(0, -1).map((p) => p.id)]));
  };

  const branche = (parent: string | null, profondeur: number) => (
    <ul className={cn(profondeur > 0 && "ms-4 border-s border-gray-100 ps-2 dark:border-gray-800")}>
      {(enfants.get(parent) ?? []).map((z) => {
        const sous = enfants.get(z.id) ?? [];
        const ouverte = ouvertes.has(z.id);
        return (
          <li key={z.id}>
            <div
              className={cn(
                "flex items-center gap-1 rounded-lg pe-2",
                choisie === z.id ? "bg-brand-50 dark:bg-brand-500/10" : "hover:bg-gray-50 dark:hover:bg-white/[0.03]",
              )}
            >
              <button
                type="button"
                aria-label={ouverte ? t("replier", { nom: z.nom }) : t("deplier", { nom: z.nom })}
                aria-expanded={ouverte}
                onClick={() => basculer(z.id)}
                className={cn("flex size-7 shrink-0 items-center justify-center text-gray-400", sous.length === 0 && "invisible")}
              >
                <ChevronRightIcon className={cn("size-4 transition-transform rtl:rotate-180", ouverte && "rotate-90 rtl:rotate-90")} />
              </button>
              <button type="button" onClick={() => setChoisie(z.id)} className="flex min-w-0 flex-1 items-center justify-between gap-2 py-1.5 text-start">
                <span className="truncate text-sm text-gray-800 dark:text-white/90">{z.nom}</span>
                <span className="shrink-0 text-xs text-gray-400 tabular-nums">
                  {z.nb_revendeurs > 0 ? t("revendeursCourt", { nombre: z.nb_revendeurs }) : ""}
                </span>
              </button>
            </div>
            {ouverte && sous.length > 0 && branche(z.id, profondeur + 1)}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <PageMeta title={t("title")} description={tPages("zones")} />
      <PageBreadcrumb pageTitle={t("title")} />

      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
          <Card className="gap-4">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {t("compte", {
                regions: zones.filter((z) => z.niveau === "region").length,
                departements: zones.filter((z) => z.niveau === "departement").length,
                communes: zones.filter((z) => z.niveau === "commune").length,
                quartiers: zones.filter((z) => z.niveau === "quartier").length,
              })}
            </p>
            <SearchInput value={recherche} onChange={setRecherche} placeholder={t("recherche")} />
            {recherche.trim() ? (
              <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                {trouvees.length === 0 ? (
                  <li className="py-3 text-sm text-gray-500 dark:text-gray-400">{t("aucune")}</li>
                ) : (
                  trouvees.map((z) => (
                    <li key={z.id}>
                      <button
                        type="button"
                        onClick={() => {
                          choisir(z);
                          setRecherche("");
                        }}
                        className="block w-full py-2 text-start"
                      >
                        <span className="block text-sm font-medium text-gray-800 dark:text-white/90">{z.nom}</span>
                        <span className="block text-xs text-gray-500 dark:text-gray-400">
                          {tNiveaux(z.niveau)} · {chemin(z).slice(0, -1).map((p) => p.nom).join(" › ") || "—"}
                        </span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            ) : (
              <div className="max-h-[65vh] overflow-y-auto">{branche(null, 0)}</div>
            )}
          </Card>

          <Card className="gap-4 self-start xl:sticky xl:top-24">
            {!zone ? (
              <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">{t("choisir")}</p>
            ) : (
              <>
                <div>
                  <Badge size="sm" color="light">
                    {tNiveaux(zone.niveau)}
                  </Badge>
                  <CardTitle className="mt-2 mb-0">{zone.nom}</CardTitle>
                  <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{chemin(zone).slice(0, -1).map((p) => p.nom).join(" › ") || t("niger")}</p>
                </div>
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  {[
                    { label: t("sousZones"), valeur: zone.nb_sous_zones },
                    { label: t("revendeurs"), valeur: zone.nb_revendeurs },
                    { label: t("comptes"), valeur: zone.nb_comptes },
                  ].map((c) => (
                    <div key={c.label} className="rounded-lg bg-gray-50 px-3 py-2 dark:bg-white/[0.03]">
                      <dt className="text-xs text-gray-500 dark:text-gray-400">{c.label}</dt>
                      <dd className="font-semibold tabular-nums">{formatNombre(c.valeur)}</dd>
                    </div>
                  ))}
                </dl>
                <p className="flex items-center gap-2 text-sm text-gray-600 dark:text-gray-400">
                  <MapIcon className="size-4" />
                  {zone.latitude !== null && zone.longitude !== null
                    ? t("coordonnees", { latitude: zone.latitude.toFixed(4), longitude: zone.longitude.toFixed(4) })
                    : t("sansPosition")}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const place = [...chemin(zone)].reverse().find((z) => z.latitude !== null && z.longitude !== null);
                      setEdition({
                        type: "modifier",
                        zone,
                        centre: place && place.latitude !== null && place.longitude !== null ? { latitude: place.latitude, longitude: place.longitude } : null,
                      });
                    }}
                  >
                    <PencilIcon />
                    {t("modifier")}
                  </Button>
                  {(zone.niveau === "departement" || zone.niveau === "commune") && (
                    <Button type="button" size="sm" onClick={() => setEdition({ type: "ajouter", parent: zone })}>
                      <PlusIcon />
                      {t(zone.niveau === "departement" ? "ajouterCommune" : "ajouterQuartier")}
                    </Button>
                  )}
                  {(zone.niveau === "commune" || zone.niveau === "quartier") && (
                    <Button type="button" variant="outline" size="sm" onClick={() => setCorbeille(zone)}>
                      <TrashBinIcon />
                      {t("corbeille")}
                    </Button>
                  )}
                </div>
                {zone.niveau === "region" && <p className="text-xs text-gray-500 dark:text-gray-400">{t("regionAide")}</p>}
              </>
            )}
          </Card>
        </div>
      )}

      <ZoneDialog
        edition={edition}
        onClose={() => setEdition(null)}
        onDone={() => {
          // La nouvelle zone apparaît sous son parent, déplié.
          if (edition?.type === "ajouter") setOuvertes(new Set([...ouvertes, edition.parent.id]));
          reload();
        }}
      />
      <ConfirmDialog
        open={corbeille !== null}
        onOpenChange={(open) => !open && setCorbeille(null)}
        title={t("corbeilleTitre", { nom: corbeille?.nom ?? "" })}
        description={t("corbeilleDescription")}
        confirmLabel={t("corbeille")}
        destructive
        onConfirm={async () => {
          if (!corbeille) return null;
          const echec = await zoneALaCorbeille(corbeille.id);
          if (echec) return echec.cle === "regle" ? echec.message : t("refuse");
          setChoisie(null);
          reload();
          return null;
        }}
      />
    </>
  );
}
