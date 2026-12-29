import { useSynchro } from "@/lib/synchro";
import {
  lireAlertes,
  lireAlertesVues,
  lireAPayer,
  lireCatalogue,
  lireCommandes,
  lireEncaissements,
  lireEntreprise,
  lireLivraisonsAFaire,
  lireModes,
  lireMouvements,
  lireObjectif,
  lireResultatsVisites,
  lireStock,
  lireTourneesAVenir,
  type Alerte,
  type APayer,
  type Catalogue,
  type CommandeDetail,
  type Encaissement,
  type Entreprise,
  type LigneStock,
  type LivraisonAFaire,
  type ModePaiement,
  type Mouvement,
} from "@/lib/vente";
import { useEffect, useState } from "react";

export interface EtatVente {
  catalogue: Catalogue;
  modes: ModePaiement[];
  stock: LigneStock[];
  mouvements: Mouvement[];
  aPayer: APayer[];
  livraisons: LivraisonAFaire[];
  commandes: CommandeDetail[];
  encaissements: Encaissement[];
  alertes: Alerte[];
  tourneesAVenir: { id: string; nom: string | null; jour: string }[];
  objectif: { mois: string; chiffre_affaires: number; realise: number } | null;
  entreprise: Entreprise;
  resultats: Record<string, string[]>;
  vues: string[];
}

/** Catalogue, stock, impayés, livraisons… gardés dans le téléphone, relus après chaque action ou synchronisation. */
export function useVente(): EtatVente | null {
  const { version } = useSynchro();
  const [etat, setEtat] = useState<EtatVente | null>(null);
  useEffect(() => {
    let actif = true;
    void Promise.all([
      lireCatalogue(),
      lireModes(),
      lireStock(),
      lireMouvements(),
      lireAPayer(),
      lireLivraisonsAFaire(),
      lireCommandes(),
      lireEncaissements(),
      lireAlertes(),
      lireTourneesAVenir(),
      lireObjectif(),
      lireEntreprise(),
      lireResultatsVisites(),
      lireAlertesVues(),
    ]).then(([catalogue, modes, stock, mouvements, aPayer, livraisons, commandes, encaissements, alertes, tourneesAVenir, objectif, entreprise, resultats, vues]) => {
      if (actif) setEtat({ catalogue, modes, stock, mouvements, aPayer, livraisons, commandes, encaissements, alertes, tourneesAVenir, objectif, entreprise, resultats, vues });
    });
    return () => {
      actif = false;
    };
  }, [version]);
  return etat;
}

export interface AlerteTelephone {
  id: string;
  gravite: "information" | "attention" | "critique";
  titre: string;
  message: string | null;
  date: string;
  /** Clé de texte pour les alertes composées par le téléphone. */
  cle?: "tournee" | "rejet";
  valeurs?: Record<string, string>;
}

/**
 * Alertes du commercial (cahier, 5.2) : celles de ses revendeurs (créées par
 * la base), les tournées qui lui sont attribuées, ses encaissements rejetés.
 */
export function alertesDuTelephone(v: EtatVente): AlerteTelephone[] {
  return [
    ...v.encaissements
      .filter((e) => e.statut === "rejete")
      .map((e) => ({
        id: `rejet:${e.id}`,
        gravite: "critique" as const,
        titre: "",
        message: e.motif_rejet,
        date: e.encaisse_le,
        cle: "rejet" as const,
        valeurs: { numero: e.numero, nom: e.revendeur_nom },
      })),
    ...v.tourneesAVenir.map((x) => ({
      id: `tournee:${x.id}`,
      gravite: "information" as const,
      titre: "",
      message: x.nom,
      date: `${x.jour}T08:00:00+01:00`,
      cle: "tournee" as const,
      valeurs: { jour: x.jour },
    })),
    ...v.alertes.map((a) => ({ id: a.id, gravite: a.gravite, titre: a.titre, message: a.message, date: a.created_at })),
  ].sort((a, b) => b.date.localeCompare(a.date));
}
