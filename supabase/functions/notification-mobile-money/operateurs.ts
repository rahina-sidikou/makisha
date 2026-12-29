/**
 * Un adaptateur par opérateur Mobile Money : comment vérifier qu'une
 * notification vient bien de lui, et comment la lire. Le format exact
 * (champs, signature, réponse attendue) s'obtient avec le contrat : les
 * adaptateurs des opérateurs sont des squelettes, refusés tant que
 * « pret » vaut false.
 *
 * Le secret de chaque opérateur est dans une variable d'environnement
 * (MOMO_<OPERATEUR>_SECRET). Sans secret, l'adresse répond « inconnu ».
 */
import { egaux, signatureValide, variable } from "../_partage/outils.ts";

/** Ce que Makisha garde d'une notification, quel que soit l'opérateur. */
export interface NotificationLue {
  identifiant: string | null; // numéro de la notification chez l'opérateur (renvois)
  reference: string; // référence de la transaction, celle que le commercial saisit
  montant: number; // en FCFA
  telephone: string | null; // numéro du payeur
  effectueeLe: string | null; // date ISO 8601 de la transaction
  reussie: boolean; // seules les transactions réussies sont rapprochées
  modeCode?: string; // pour l'adaptateur générique seulement
}

export interface Operateur {
  /** Code du mode de paiement dans Makisha (modes_paiement.code). */
  modeCode: string | null;
  /** Nom de la variable qui contient le secret partagé avec l'opérateur. */
  variableSecret: string;
  /** false : squelette, format à obtenir avec le contrat. */
  pret: boolean;
  verifier(req: Request, corps: string, secret: string): Promise<boolean>;
  lire(corps: string): NotificationLue | null;
}

// ---------------------------------------------------------------------------
// Format générique signé (prêt) : pour un agrégateur de paiement ou un
// intermédiaire, et pour les essais.
// ---------------------------------------------------------------------------
// En-têtes :
//   X-Makisha-Horodatage : secondes depuis 1970 (heure de l'envoi)
//   X-Makisha-Signature  : HMAC-SHA256(secret, horodatage + "." + corps), en hexadécimal
// Corps JSON :
//   {"identifiant": "N-123", "mode": "airtel_money", "reference": "MP2612.1234.A56789",
//    "montant": 5000, "telephone": "+22790123456", "date": "2026-12-28T10:15:00Z", "statut": "reussie"}
// Une notification de plus de 5 minutes est refusée (rejeu).
const ECART_MAX_SECONDES = 300;

async function verifierGenerique(req: Request, corps: string, secret: string): Promise<boolean> {
  const horodatage = req.headers.get("x-makisha-horodatage") ?? "";
  if (!/^\d{9,11}$/.test(horodatage) || Math.abs(Date.now() / 1000 - Number(horodatage)) > ECART_MAX_SECONDES) {
    return false;
  }
  return signatureValide(secret, `${horodatage}.${corps}`, req.headers.get("x-makisha-signature"));
}

const texte = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null);

function lireGenerique(corps: string): NotificationLue | null {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(corps);
  } catch {
    return null;
  }
  const reference = texte(d.reference);
  const montant = typeof d.montant === "number" ? d.montant : Number(texte(d.montant) ?? NaN);
  if (!reference || !Number.isFinite(montant) || montant <= 0) return null;
  const date = texte(d.date);
  return {
    identifiant: texte(d.identifiant),
    reference,
    montant,
    telephone: texte(d.telephone),
    effectueeLe: date && !Number.isNaN(Date.parse(date)) ? new Date(date).toISOString() : null,
    reussie: d.statut === "reussie",
    modeCode: texte(d.mode) ?? undefined,
  };
}

// ---------------------------------------------------------------------------
// Opérateurs : SQUELETTES. À compléter avec la documentation remise au
// contrat, puis passer « pret » à true :
//   1. verifier : la signature de l'opérateur (nom de l'en-tête, ce qui est
//      signé, hexadécimal ou base64), ou à défaut un jeton secret dans
//      l'adresse ou un en-tête, et la liste de ses adresses IP si fournie ;
//   2. lire : les noms des champs (référence de la transaction, montant,
//      numéro du payeur, date, statut « réussie »), le montant en FCFA ;
//   3. ce que l'opérateur attend en réponse (souvent un 200 simple).
// En attendant, ils reprennent le format générique, à titre d'exemple.
// ---------------------------------------------------------------------------
function squelette(modeCode: string, nom: string): Operateur {
  return {
    modeCode,
    variableSecret: `MOMO_${nom}_SECRET`,
    pret: false,
    verifier: verifierGenerique,
    lire: lireGenerique,
  };
}

export const OPERATEURS: Record<string, Operateur> = {
  generique: { modeCode: null, variableSecret: "MOMO_GENERIQUE_SECRET", pret: true, verifier: verifierGenerique, lire: lireGenerique },
  airtel: squelette("airtel_money", "AIRTEL"),
  moov: squelette("moov_money", "MOOV"),
  orange: squelette("orange_money", "ORANGE"),
  nita: squelette("nita", "NITA"),
};

/** Le secret d'un opérateur (absent : pas encore branché). */
export const secretDe = (operateur: Operateur) => variable(operateur.variableSecret);

/** Pour un opérateur qui ne signe pas mais met un jeton secret dans l'adresse (?cle=…). */
export function jetonDansAdresse(req: Request, secret: string): boolean {
  return egaux(new URL(req.url).searchParams.get("cle") ?? "", secret);
}
