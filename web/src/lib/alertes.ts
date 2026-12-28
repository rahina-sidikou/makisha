import { commandePath, commercialPath, paths, revendeurPath } from "@/config/paths";
import { supabase } from "@/lib/supabase";

/**
 * Alertes (cahier, 3.13 et 4.6) : créées par la base, jamais à la main.
 * Le siège les marque « vues » ou « résolues ».
 */

export const TYPES_ALERTE = [
  "impaye",
  "plafond_depasse",
  "revendeur_inactif",
  "rupture",
  "stock_bas",
  "peremption_proche",
  "stock_embarque_negatif",
  "passage_non_confirme",
] as const;
export type TypeAlerte = (typeof TYPES_ALERTE)[number];
export type GraviteAlerte = "info" | "attention" | "critique";
export type StatutAlerte = "ouverte" | "vue" | "resolue";

export interface Alerte {
  id: string;
  type: TypeAlerte;
  gravite: GraviteAlerte;
  titre: string;
  message: string | null;
  statut: StatutAlerte;
  created_at: string;
  resolue_le: string | null;
  resolue_par_nom: string | null;
  revendeur_id: string | null;
  revendeur_nom: string | null;
  produit_id: string | null;
  produit_nom: string | null;
  lot_id: string | null;
  numero_lot: string | null;
  emplacement_id: string | null;
  emplacement_nom: string | null;
  emplacement_entrepot: boolean;
  commande_id: string | null;
  commande_numero: string | null;
  agent_id: string | null;
  agent_nom: string | null;
}

const RANG_GRAVITE: Record<GraviteAlerte, number> = { critique: 0, attention: 1, info: 2 };

/** Les plus graves d'abord, puis les plus récentes. */
export const trierAlertes = (a: Alerte, b: Alerte) =>
  RANG_GRAVITE[a.gravite] - RANG_GRAVITE[b.gravite] || b.created_at.localeCompare(a.created_at);

export async function chargerAlertes(): Promise<Alerte[]> {
  const { data, error } = await supabase.from("alertes_liste").select("*").order("created_at", { ascending: false }).limit(2000);
  if (error) throw error;
  return data as Alerte[];
}

/** Pour la cloche : le nombre d'alertes nouvelles et les plus importantes à traiter. */
export async function chargerCloche() {
  const [nouvelles, aTraiter] = await Promise.all([
    supabase.from("alertes").select("id", { count: "exact", head: true }).eq("statut", "ouverte"),
    supabase.from("alertes_liste").select("*").neq("statut", "resolue").order("created_at", { ascending: false }).limit(200),
  ]);
  if (nouvelles.error) throw nouvelles.error;
  if (aTraiter.error) throw aTraiter.error;
  const liste = (aTraiter.data as Alerte[]).sort((a, b) =>
    a.statut === b.statut ? trierAlertes(a, b) : a.statut === "ouverte" ? -1 : 1,
  );
  return { nouvelles: nouvelles.count ?? 0, aTraiter: liste.length, dernieres: liste.slice(0, 6) };
}

export async function marquerAlertes(ids: string[], statut: "vue" | "resolue") {
  if (ids.length === 0) return null;
  const { error } = await supabase.from("alertes").update({ statut }).in("id", ids).neq("statut", "resolue");
  return error ? error.message : null;
}

/** La page où l'on règle le problème signalé. */
export function lienAlerte(a: Alerte): string | null {
  switch (a.type) {
    case "impaye":
      return a.commande_id ? commandePath(a.commande_id) : a.revendeur_id ? revendeurPath(a.revendeur_id) : paths.creances;
    case "plafond_depasse":
    case "revendeur_inactif":
      return a.revendeur_id ? revendeurPath(a.revendeur_id) : null;
    case "passage_non_confirme":
      return a.agent_id ? `${commercialPath(a.agent_id)}?onglet=visites` : null;
    case "stock_embarque_negatif": {
      const agent = a.agent_id ?? (a.emplacement_entrepot ? null : a.emplacement_id);
      return agent ? `${commercialPath(agent)}?onglet=stock` : paths.stockEtat;
    }
    case "peremption_proche":
      return paths.stockLots;
    case "stock_bas":
    case "rupture":
      return paths.stockEtat;
  }
}

/** L'élément concerné, en quelques mots ; `lot` met en forme un numéro de lot. */
export function sujetAlerte(a: Alerte, lot: (numero: string) => string): string | null {
  return (
    [
      a.revendeur_nom,
      a.commande_numero,
      a.produit_nom && (a.numero_lot ? `${a.produit_nom} · ${lot(a.numero_lot)}` : a.produit_nom),
      a.emplacement_nom && a.emplacement_nom !== a.agent_nom ? a.emplacement_nom : null,
      a.agent_nom,
    ]
      .filter(Boolean)
      .join(" · ") || null
  );
}
