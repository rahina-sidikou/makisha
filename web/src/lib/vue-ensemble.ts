import type { Alerte } from "@/lib/alertes";
import type { StatutCommande } from "@/lib/commandes";
import { supabase } from "@/lib/supabase";
import type { Activite } from "@/lib/terrain";

/**
 * Vue d'ensemble (cahier, 4.4) : une seule lecture renvoie les chiffres de
 * la période, ceux de la période précédente et tout ce que la page montre.
 */

export interface Chiffres {
  ca: number;
  commandes: number;
  marge: number;
  encaissements: number;
  mobile_money: number;
  visites: number;
  visites_commande: number;
  commerciaux_actifs: number;
}

export interface VueEnsemble {
  actuel: Chiffres;
  precedent: Chiffres;
  commerciaux_total: number;
  creances: { total: number; retard: number };
  alertes: { ouvertes: number; critiques: number };
  serie: { jour: string; ca: number }[];
  produits: { id: string; nom: string; unite: string; ca: number; quantite: number }[];
  regions: { id: string | null; nom: string | null; ca: number }[];
  objectif: { mois: string; objectif: number; realise: number };
  classement: { id: string; nom: string; ca: number; commandes: number; visites: number; objectif_mois: number | null; ca_mois: number }[];
  dernieres_commandes: {
    id: string;
    numero: string;
    statut: StatutCommande;
    date_commande: string;
    montant_total: number;
    revendeur_nom: string;
    agent_nom: string | null;
  }[];
  a_valider: {
    nombre: number;
    montant: number;
    liste: { id: string; numero: string | null; montant: number; encaisse_le: string; revendeur_nom: string; mode_libelle: string; encaisse_par_nom: string | null }[];
  };
  alertes_critiques: Alerte[];
  fil: (Activite & { agent_nom: string })[];
}

export interface FiltresVueEnsemble {
  debut: string;
  fin: string;
  region: string;
  superviseur: string;
}

// L'argument de useRemoteData doit être une valeur simple : les filtres tiennent dans une chaîne.
export const cleFiltres = (f: FiltresVueEnsemble) => [f.debut, f.fin, f.region, f.superviseur].join("|");

// Les montants arrivent en texte ou en nombre selon leur type en base.
const nombres = <T extends object>(objet: T): T =>
  Object.fromEntries(Object.entries(objet).map(([cle, valeur]) => [cle, typeof valeur === "string" && /^-?\d+(\.\d+)?$/.test(valeur) ? Number(valeur) : valeur])) as T;

export async function chargerVueEnsemble(cle: string): Promise<VueEnsemble | null> {
  if (!cle) return null;
  const [debut, fin, region, superviseur] = cle.split("|");
  const { data, error } = await supabase.rpc("vue_ensemble", {
    p_debut: debut,
    p_fin: fin,
    p_region: region || null,
    p_superviseur: superviseur || null,
  });
  if (error) throw error;
  const v = data as VueEnsemble;
  return {
    ...v,
    actuel: nombres(v.actuel),
    precedent: nombres(v.precedent),
    serie: v.serie.map((p) => ({ jour: p.jour, ca: Number(p.ca) })),
    produits: v.produits.map((p) => ({ ...p, ca: Number(p.ca), quantite: Number(p.quantite) })),
    regions: v.regions.map((r) => ({ ...r, ca: Number(r.ca) })),
    objectif: { ...v.objectif, objectif: Number(v.objectif.objectif), realise: Number(v.objectif.realise) },
    classement: v.classement.map((c) => ({
      ...c,
      ca: Number(c.ca),
      ca_mois: Number(c.ca_mois),
      objectif_mois: c.objectif_mois === null ? null : Number(c.objectif_mois),
    })),
    creances: { total: Number(v.creances.total), retard: Number(v.creances.retard) },
    a_valider: { ...v.a_valider, montant: Number(v.a_valider.montant), liste: v.a_valider.liste.map((p) => ({ ...p, montant: Number(p.montant) })) },
    dernieres_commandes: v.dernieres_commandes.map((c) => ({ ...c, montant_total: Number(c.montant_total) })),
  };
}

/** Les listes des filtres : régions et superviseurs. */
export async function chargerFiltresVueEnsemble() {
  const [regions, superviseurs] = await Promise.all([
    supabase.from("zones").select("id, nom").eq("niveau", "region").order("nom"),
    supabase.from("profiles").select("id, nom_complet").eq("role", "superviseur").is("deleted_at", null).order("nom_complet"),
  ]);
  if (regions.error) throw regions.error;
  if (superviseurs.error) throw superviseurs.error;
  return {
    regions: regions.data as { id: string; nom: string }[],
    superviseurs: superviseurs.data as { id: string; nom_complet: string }[],
  };
}
