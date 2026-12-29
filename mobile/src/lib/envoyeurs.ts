import type { Envoi } from "@/lib/base-locale";
import { supabase } from "@/lib/supabase";
import { oublierArretLocal } from "@/lib/terrain";

/**
 * Comment chaque enregistrement du téléphone part au siège. Les créations
 * portent l'identifiant du téléphone : renvoyées, elles sont refusées comme
 * doublon (23505), ce qui compte comme envoyé. Les règles (journée,
 * distance, résultat de visite…) restent appliquées par la base du siège.
 */

export type Reponse = { error: { code?: string; message: string } | null };
type Envoyeur = (donnees: never, envoi: Envoi) => Promise<Reponse>;

// Base64 → octets, pour envoyer une photo.
function octets(base64: string) {
  const binaire = atob(base64);
  const resultat = new Uint8Array(binaire.length);
  for (let i = 0; i < binaire.length; i++) resultat[i] = binaire.charCodeAt(i);
  return resultat;
}

export const ENVOYEURS: Record<string, Envoyeur> = {
  "profil.langue": async (d: { id: string; langue: string }) => supabase.from("profiles").update({ langue: d.langue }).eq("id", d.id),

  "journee.debut": async (d: Record<string, unknown>) => supabase.from("journees_agent").insert(d),
  // Déjà commencée ailleurs (autre téléphone, siège) : le doublon est refusé, la journée existe.
  "journee.fin": async ({ agent_id, jour, ...fin }: { agent_id: string; jour: string } & Record<string, unknown>) => {
    const reponse = await supabase.from("journees_agent").update(fin).eq("agent_id", agent_id).eq("jour", jour).select("id");
    if (!reponse.error && reponse.data.length === 0) return { error: { message: "La journée n’a pas été trouvée au siège : synchronisez le début de journée d’abord." } };
    return reponse;
  },

  position: async (d: Record<string, unknown>) => supabase.from("positions_gps").insert(d),

  "revendeur.creation": async (d: Record<string, unknown>) => supabase.from("revendeurs").insert(d),

  "visite.arrivee": async (d: Record<string, unknown>) => supabase.from("visites").insert(d),
  "visite.fin": async ({ id, ...fin }: { id: string } & Record<string, unknown>) => supabase.from("visites").update(fin).eq("id", id),

  photo: async (d: { chemin: string; base64: string; type: string }) => {
    const { error } = await supabase.storage.from("preuves").upload(d.chemin, octets(d.base64), { contentType: d.type, upsert: false });
    // Déjà reçue lors d'un envoi précédent.
    if (error && /already exists|duplicate/i.test(error.message)) return { error: null };
    return { error: error ? { message: error.message } : null };
  },

  // Ventes, encaissements, livraisons, relevés : une fonction de la base fait tout d'un coup,
  // et ne refait rien si l'opération est déjà arrivée.
  vente: async (d: Record<string, unknown>) => supabase.rpc("enregistrer_vente_terrain", { p: d }),
  encaissement: async (d: Record<string, unknown>) => supabase.rpc("enregistrer_encaissement_terrain", { p: d }),
  livraison: async (d: Record<string, unknown>) => supabase.rpc("valider_livraison_terrain", { p: d }),
  releve: async (d: Record<string, unknown>) => supabase.rpc("enregistrer_releve_terrain", { p: d }),
  mouvement: async (d: Record<string, unknown>) => supabase.from("mouvements_stock").insert(d),

  "arret.fait": async ({ id, ...changement }: { id: string } & Record<string, unknown>) => {
    const reponse = await supabase.from("tournee_arrets").update(changement).eq("id", id);
    if (!reponse.error) await oublierArretLocal(id);
    return reponse;
  },
  "arret.saute": async ({ id, ...changement }: { id: string } & Record<string, unknown>) => {
    const reponse = await supabase.from("tournee_arrets").update(changement).eq("id", id);
    if (!reponse.error) await oublierArretLocal(id);
    return reponse;
  },
};
