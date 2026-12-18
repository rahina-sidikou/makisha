import { LoadFailure } from "@/components/shared/load-failure";
import { PageMeta } from "@/components/shared/page-meta";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useSidebar } from "@/components/ui/sidebar";
import { useLeafletMap } from "@/hooks/use-leaflet-map";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import {
  chargerCarte,
  chargerJourneeDuJour,
  type RevendeurCarte,
  type Visite,
} from "@/lib/terrain";
import { formatDepuis } from "@/utils/format";
import { useEffect, useRef, useState } from "react";
import { CarteTerrain, type CommercialPlace } from "./carte-terrain";
import {
  estPlace,
  FILTRES_VIDES,
  fraicheur,
  garderCommercial,
  garderRevendeur,
  passagesDuJour,
  TOUS,
  type Couches,
  type Filtres,
  type Selection,
} from "./data";
import { FiltresCarte } from "./filtres";
import { Legende } from "./legende";
import { PanneauApercu, type MembreEquipe } from "./panneau-apercu";
import { PanneauSelection, type ElementSelectionne } from "./panneau-selection";

const RAFRAICHISSEMENT_MS = 30_000;

// Pas de commercial choisi : pas de journée à lire.
const chargerJournee = (agentId: string) =>
  agentId ? chargerJourneeDuJour(agentId) : Promise.resolve(null);

export default function CartePage() {
  const t = useTranslations("carte");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");

  const { data, failed, loading, reload } = useRemoteData(chargerCarte, null);

  // Plus de place pour la carte : le menu se replie en arrivant et se
  // rouvre en partant s'il était ouvert. Il reste accessible au survol.
  const sidebar = useSidebar();
  const menu = useRef(sidebar);
  useEffect(() => {
    menu.current = sidebar;
  });
  useEffect(() => {
    const etaitOuvert = menu.current.open;
    menu.current.setOpen(false);
    return () => {
      if (etaitOuvert) menu.current.setOpen(true);
    };
  }, []);
  const { ref, map } = useLeafletMap();

  const [filtres, setFiltres] = useState<Filtres>(FILTRES_VIDES);
  const [couches, setCouches] = useState<Couches>({
    commerciaux: true,
    revendeurs: true,
    entrepots: true,
  });
  const [selection, setSelection] = useState<Selection | null>(null);

  // Choisir un commercial suffit : son trajet sur la carte, sa journée dans le panneau.
  const agentChoisi = selection?.type === "commercial" ? selection.id : "";
  const {
    data: journee,
    loading: journeeEnChargement,
    reload: reloadJournee,
  } = useRemoteData(chargerJournee, agentChoisi);

  // La carte se relit toute seule.
  useEffect(() => {
    const minuterie = window.setInterval(() => {
      reload();
      reloadJournee();
    }, RAFRAICHISSEMENT_MS);
    return () => window.clearInterval(minuterie);
  }, [reload, reloadJournee]);

  const revendeurParId = new Map<string, RevendeurCarte>(
    (data?.revendeurs ?? []).map((revendeur) => [revendeur.id, revendeur]),
  );

  const commerciaux = (data?.commerciaux ?? []).filter((commercial) =>
    garderCommercial(commercial, filtres),
  );
  const revendeurs = (data?.revendeurs ?? []).filter((revendeur) =>
    garderRevendeur(revendeur, filtres),
  );
  const visites = (data?.visites ?? []).filter((visite) => {
    const revendeur = revendeurParId.get(visite.revendeur_id);
    return (
      (filtres.commercial === TOUS || visite.agent_id === filtres.commercial) &&
      (!revendeur ||
        garderRevendeur(revendeur, { ...filtres, commercial: TOUS }))
    );
  });

  const equipe: MembreEquipe[] = commerciaux.map((commercial) => ({
    commercial,
    fraicheur: fraicheur(commercial, data?.chargeLe ?? 0, data?.jour ?? ""),
    nbVisites: visites.filter((visite) => visite.agent_id === commercial.id)
      .length,
  }));

  const commerciauxPlaces: CommercialPlace[] = couches.commerciaux
    ? equipe.flatMap(({ commercial, fraicheur }) =>
        commercial.position
          ? [
              {
                id: commercial.id,
                nom_complet: commercial.nom_complet,
                latitude: commercial.position.latitude,
                longitude: commercial.position.longitude,
                fraicheur,
                bulle: `${commercial.nom_complet} · ${formatDepuis(commercial.position.capture_le)}`,
              },
            ]
          : [],
      )
    : [];

  const element = ((): ElementSelectionne | null => {
    if (!selection || !data) return null;
    if (selection.type === "commercial") {
      const commercial = data.commerciaux.find((c) => c.id === selection.id);
      return commercial
        ? {
            type: "commercial",
            commercial,
            fraicheur: fraicheur(commercial, data.chargeLe, data.jour),
          }
        : null;
    }
    if (selection.type === "revendeur") {
      const revendeur = revendeurParId.get(selection.id);
      return revendeur ? { type: "revendeur", revendeur } : null;
    }
    const entrepot = data.entrepots.find((e) => e.id === selection.id);
    return entrepot ? { type: "entrepot", entrepot } : null;
  })();

  const choisirCommercial = (id: string) => {
    setSelection({ type: "commercial", id });
    // Pas en journée : pas de trajet à cadrer, on montre sa dernière position.
    const membre = equipe.find((m) => m.commercial.id === id);
    if (
      map &&
      membre?.commercial.position &&
      membre.fraicheur === "horsJournee"
    ) {
      const { latitude, longitude } = membre.commercial.position;
      map.flyTo([latitude, longitude], Math.max(map.getZoom(), 12));
    }
  };

  const montrerVisite = (visite: Visite) => {
    setSelection({ type: "revendeur", id: visite.revendeur_id });
    const revendeur = revendeurParId.get(visite.revendeur_id);
    if (map && revendeur && estPlace(revendeur)) {
      map.flyTo(
        [revendeur.latitude, revendeur.longitude],
        Math.max(map.getZoom(), 15),
      );
    }
  };

  return (
    <>
      <PageMeta title={t("title")} description={tPages("carte")} />

      {loading ? (
        <div className="grid gap-4" aria-busy="true">
          <Skeleton className="h-11 w-56 rounded-lg bg-gray-200 dark:bg-gray-800" />
          <Skeleton className="h-[60dvh] rounded-2xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid gap-4">
          {/* Titre et filtres sur une seule ligne : la hauteur va à la carte. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-title-sm font-semibold text-gray-800 dark:text-white/90">
              {t("title")}
            </h2>
            <FiltresCarte
              zones={data.zones}
              commerciaux={data.commerciaux}
              filtres={filtres}
              couches={couches}
              onFiltres={(suivants) => {
                setFiltres(suivants);
                setSelection(null);
              }}
              onCouches={setCouches}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 lg:h-[calc(100dvh-12rem)] lg:min-h-[520px] lg:grid-cols-[minmax(0,1fr)_320px]">
            <div className="flex h-[60dvh] min-h-[380px] flex-col overflow-hidden rounded-2xl border border-gray-200 lg:h-auto dark:border-gray-800">
              <div className="min-h-0 flex-1">
                <CarteTerrain
                  mapRef={ref}
                  map={map}
                  commerciaux={commerciauxPlaces}
                  revendeurs={
                    couches.revendeurs ? revendeurs.filter(estPlace) : []
                  }
                  entrepots={
                    couches.entrepots ? data.entrepots.filter(estPlace) : []
                  }
                  passages={passagesDuJour(visites)}
                  selection={selection}
                  onSelect={setSelection}
                  trajet={
                    journee && agentChoisi
                      ? {
                          agentId: agentChoisi,
                          positions: journee.positions,
                          visites: journee.visites,
                        }
                      : null
                  }
                  cadrage={JSON.stringify(filtres)}
                />
              </div>
              <Legende />
            </div>

            <Card className="max-h-[75dvh] gap-0 overflow-hidden p-0 sm:p-0 lg:max-h-none">
              {element ? (
                <PanneauSelection
                  element={element}
                  visites={data.visites}
                  journee={agentChoisi ? journee : null}
                  journeeEnChargement={
                    Boolean(agentChoisi) && journeeEnChargement
                  }
                  onClose={() => setSelection(null)}
                />
              ) : (
                <PanneauApercu
                  equipe={equipe}
                  visites={visites}
                  sansPosition={revendeurs.filter(
                    (revendeur) => !estPlace(revendeur),
                  )}
                  chargeLe={data.chargeLe}
                  onCommercial={choisirCommercial}
                  onVisite={montrerVisite}
                  onActualiser={reload}
                />
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
