import { useSynchro } from "@/lib/synchro";
import {
  lireHistorique,
  lireJournee,
  lirePortefeuille,
  lireTournee,
  lireVisiteEnCours,
  lireVisitesDuJour,
  lireZones,
  type CommandeHistorique,
  type Journee,
  type Revendeur,
  type Tournee,
  type Visite,
  type VisiteHistorique,
  type Zone,
} from "@/lib/terrain";
import { useEffect, useState } from "react";

export interface EtatTerrain {
  journee: Journee | null;
  tournee: Tournee | null;
  visites: Visite[];
  enCours: Visite | null;
  portefeuille: Revendeur[];
  historique: { commandes: CommandeHistorique[]; visites: VisiteHistorique[] };
  zones: Zone[];
}

/** L'état du terrain gardé dans le téléphone, relu après chaque action ou synchronisation. */
export function useTerrain(): EtatTerrain | null {
  const { version } = useSynchro();
  const [etat, setEtat] = useState<EtatTerrain | null>(null);
  useEffect(() => {
    let actif = true;
    void Promise.all([lireJournee(), lireTournee(), lireVisitesDuJour(), lireVisiteEnCours(), lirePortefeuille(), lireHistorique(), lireZones()]).then(
      ([journee, tournee, visites, enCours, portefeuille, historique, zones]) => {
        if (actif) setEtat({ journee, tournee, visites, enCours, portefeuille, historique, zones });
      },
    );
    return () => {
      actif = false;
    };
  }, [version]);
  return etat;
}
