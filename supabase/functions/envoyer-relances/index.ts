/**
 * Envoi automatique des relances (module 14, cahier 3.10).
 *
 * À appeler régulièrement (toutes les 15 minutes en journée, voir
 * LISEZMOI.md) avec « Authorization: Bearer <MAKISHA_CLE_TACHES> ».
 * Prend les relances SMS / WhatsApp à envoyer des canaux allumés dans les
 * réglages ET branchés ici (adaptateur choisi par variable), les confie au
 * fournisseur, puis note chaque résultat : envoyée (référence du
 * fournisseur), échouée (motif), ou à retenter après une panne passagère.
 * Sans fournisseur branché, elle ne fait rien : les relances restent à
 * envoyer en un clic depuis le tableau de bord.
 */
import { appelAutorise, appelerBase, messageErreur, reponse } from "../_partage/outils.ts";
import { envoyeurDuCanal, type CanalAuto, type Envoyeur, type RelanceAEnvoyer, type ResultatEnvoi } from "./adaptateurs.ts";

// Par passage : de quoi rester loin de la durée maximale d'une fonction Edge.
const LIMITE = 50;

Deno.serve(async (req) => {
  if (req.method !== "POST") return reponse(405, { erreur: "Méthode non permise" });
  const autorise = appelAutorise(req, "MAKISHA_CLE_TACHES");
  if (autorise === null) return reponse(503, { erreur: "MAKISHA_CLE_TACHES n'est pas définie" });
  if (!autorise) return reponse(401, { erreur: "Non autorisé" });

  // Les canaux branchés. Une configuration incomplète est signalée, l'autre canal part quand même.
  const envoyeurs = new Map<CanalAuto, Envoyeur>();
  const problemes: string[] = [];
  for (const canal of ["sms", "whatsapp"] as const) {
    try {
      const envoyeur = envoyeurDuCanal(canal);
      if (envoyeur) envoyeurs.set(canal, envoyeur);
    } catch (erreur) {
      problemes.push(`${canal} : ${messageErreur(erreur)}`);
    }
  }
  if (envoyeurs.size === 0) {
    return reponse(200, { envoyees: 0, echouees: 0, reportees: 0, problemes, message: "Aucun fournisseur branché" });
  }

  try {
    const relances = await appelerBase<RelanceAEnvoyer[]>("fn_relances_a_envoyer", {
      p_canaux: [...envoyeurs.keys()],
      p_limite: LIMITE,
    });
    const bilan = { envoyees: 0, echouees: 0, reportees: 0, deja_traitees: 0 };

    // Une à une : les fournisseurs limitent souvent le nombre d'envois par seconde.
    for (const relance of relances) {
      const envoyeur = envoyeurs.get(relance.canal);
      let resultat: ResultatEnvoi;
      try {
        resultat = envoyeur
          ? await envoyeur.envoyer(relance)
          : { envoyee: false, definitif: false, erreur: "Canal non branché" };
      } catch (erreur) {
        // Réseau coupé, délai dépassé : on retentera.
        resultat = { envoyee: false, definitif: false, erreur: messageErreur(erreur) };
      }
      const statut = await appelerBase<string>("fn_resultat_envoi_relance", {
        p_relance: relance.id,
        p_envoyee: resultat.envoyee,
        p_reference: resultat.envoyee ? resultat.reference : null,
        p_erreur: resultat.envoyee ? null : resultat.erreur,
        p_definitif: resultat.envoyee ? true : resultat.definitif,
      });
      if (statut === "envoyee" && resultat.envoyee) bilan.envoyees++;
      else if (statut === "echouee") bilan.echouees++;
      else if (statut === "planifiee") bilan.reportees++;
      else bilan.deja_traitees++; // payée ou envoyée à la main pendant l'envoi
    }
    return reponse(200, { ...bilan, problemes });
  } catch (erreur) {
    console.error("envoyer-relances :", messageErreur(erreur));
    return reponse(500, { erreur: "Envoi interrompu", problemes });
  }
});
