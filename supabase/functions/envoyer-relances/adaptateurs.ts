/**
 * Les fournisseurs d'envoi des relances. Un adaptateur par fournisseur,
 * choisi par canal avec une variable d'environnement :
 *   RELANCES_SMS_ADAPTATEUR       aucun (défaut) | http
 *   RELANCES_WHATSAPP_ADAPTATEUR  aucun (défaut) | http | meta
 * « aucun » : le canal n'est pas branché, ses relances restent à envoyer
 * en un clic depuis le tableau de bord.
 *
 * Pour un nouveau fournisseur : écrire une fonction qui rend un Envoyeur
 * (voir envoyeurMeta), l'ajouter dans envoyeurDuCanal, et ses clés dans
 * les secrets des fonctions Edge.
 */
import { numeroInternational, texteDate, texteMontant, variable } from "../_partage/outils.ts";

export type CanalAuto = "sms" | "whatsapp";

/** Une relance prise par la base (fn_relances_a_envoyer). */
export interface RelanceAEnvoyer {
  id: string;
  canal: CanalAuto;
  destinataire: string;
  message: string; // déjà écrit dans la langue du revendeur
  langue: "fr" | "ha" | "dje";
  revendeur_nom: string;
  commande_numero: string | null;
  reste_du: number | null;
  date_echeance: string | null;
  jours_retard: number | null;
  avant_echeance: boolean;
}

/**
 * envoyee : le fournisseur a accepté le message (sa référence est gardée).
 * definitif = false : panne passagère (réseau, délai, 5xx, 429), la
 * relance sera retentée au passage suivant.
 */
export type ResultatEnvoi =
  | { envoyee: true; reference: string | null }
  | { envoyee: false; erreur: string; definitif: boolean };

export interface Envoyeur {
  nom: string;
  envoyer(relance: RelanceAEnvoyer): Promise<ResultatEnvoi>;
}

/** L'envoyeur d'un canal, ou null s'il n'est pas branché. Lève une erreur si la configuration est incomplète. */
export function envoyeurDuCanal(canal: CanalAuto): Envoyeur | null {
  const choix = (variable(`RELANCES_${canal.toUpperCase()}_ADAPTATEUR`) ?? "aucun").toLowerCase();
  if (choix === "aucun") return null;
  if (choix === "http") return envoyeurHttp(canal === "sms" ? "SMS_HTTP" : "WHATSAPP_HTTP");
  if (choix === "meta" && canal === "whatsapp") return envoyeurMeta();
  throw new Error(`adaptateur « ${choix} » inconnu pour ${canal}`);
}

// ---------------------------------------------------------------------------
// HTTP générique : la plupart des passerelles SMS (et certaines WhatsApp)
// ---------------------------------------------------------------------------
// Tout se règle par variables, préfixe SMS_HTTP_ ou WHATSAPP_HTTP_ :
//   _URL              adresse de l'API d'envoi (obligatoire)
//   _METHODE          POST (défaut) ou GET
//   _CLE              la clé du fournisseur (secret), reprise par {cle}
//   _ENTETES          en-têtes, en JSON : {"Authorization": "Bearer {cle}"}
//   _CORPS            corps, en JSON, avec {destinataire} {message}
//                     {expediteur} {relance} {cle} :
//                     défaut {"to": "{destinataire}", "from": "{expediteur}", "text": "{message}"}
//   _FORMAT           json (défaut) ou formulaire (x-www-form-urlencoded)
//   _EXPEDITEUR       nom ou numéro d'expéditeur accordé par le fournisseur
//   _NUMERO           e164 (+22790123456, défaut), chiffres (22790123456) ou local (90123456)
//   _CHAMP_REFERENCE  où lire l'identifiant du message dans la réponse : messages.0.id
//   _SUCCES           pour une API qui répond 200 même en cas d'échec : status=success
const CORPS_DEFAUT = '{"to": "{destinataire}", "from": "{expediteur}", "text": "{message}"}';

/** Remplace les {mots} dans toutes les chaînes d'un modèle JSON (sans casser le JSON). */
function remplir(modele: unknown, valeurs: Record<string, string>): unknown {
  if (typeof modele === "string") return modele.replace(/\{(\w+)\}/g, (tout, mot: string) => valeurs[mot] ?? tout);
  if (Array.isArray(modele)) return modele.map((m) => remplir(m, valeurs));
  if (modele && typeof modele === "object") {
    return Object.fromEntries(Object.entries(modele).map(([cle, valeur]) => [cle, remplir(valeur, valeurs)]));
  }
  return modele;
}

/** messages.0.id → objet.messages[0].id */
function lireChemin(objet: unknown, chemin: string): unknown {
  return chemin.split(".").reduce<unknown>(
    (o, morceau) => (o !== null && typeof o === "object" ? (o as Record<string, unknown>)[morceau] : undefined),
    objet,
  );
}

function lireJson(nom: string, texte: string): unknown {
  try {
    return JSON.parse(texte);
  } catch {
    throw new Error(`${nom} n'est pas un JSON valide`);
  }
}

function formaterNumero(telephone: string, format: string): string {
  const chiffres = numeroInternational(telephone);
  if (format === "chiffres") return chiffres;
  if (format === "local") return chiffres.startsWith("227") ? chiffres.slice(3) : chiffres;
  return `+${chiffres}`;
}

/** Codes HTTP qui valent la peine d'un nouvel essai plus tard. */
const passager = (statut: number) => statut === 408 || statut === 429 || statut >= 500;

export function envoyeurHttp(prefixe: string): Envoyeur {
  const url = variable(`${prefixe}_URL`);
  if (!url) throw new Error(`${prefixe}_URL manquante`);
  const methode = (variable(`${prefixe}_METHODE`) ?? "POST").toUpperCase();
  const cle = variable(`${prefixe}_CLE`) ?? "";
  const entetes = lireJson(`${prefixe}_ENTETES`, variable(`${prefixe}_ENTETES`) ?? "{}");
  const corps = lireJson(`${prefixe}_CORPS`, variable(`${prefixe}_CORPS`) ?? CORPS_DEFAUT);
  const formulaire = variable(`${prefixe}_FORMAT`) === "formulaire";
  const expediteur = variable(`${prefixe}_EXPEDITEUR`) ?? "";
  const numero = variable(`${prefixe}_NUMERO`) ?? "e164";
  const champReference = variable(`${prefixe}_CHAMP_REFERENCE`);
  const [champSucces, valeurSucces] = (variable(`${prefixe}_SUCCES`) ?? "").split("=");

  return {
    nom: `http (${new URL(url).host})`,
    async envoyer(relance) {
      const valeurs = {
        destinataire: formaterNumero(relance.destinataire, numero),
        message: relance.message,
        expediteur,
        relance: relance.id,
        cle,
      };
      const champs = remplir(corps, valeurs) as Record<string, unknown>;
      const enTetes = new Headers(remplir(entetes, valeurs) as Record<string, string>);
      let adresse = url;
      let envoi: string | undefined;
      if (methode === "GET") {
        const u = new URL(url);
        for (const [k, v] of Object.entries(champs)) u.searchParams.set(k, String(v));
        adresse = u.toString();
      } else if (formulaire) {
        envoi = new URLSearchParams(Object.entries(champs).map(([k, v]) => [k, String(v)])).toString();
        if (!enTetes.has("content-type")) enTetes.set("content-type", "application/x-www-form-urlencoded");
      } else {
        envoi = JSON.stringify(champs);
        if (!enTetes.has("content-type")) enTetes.set("content-type", "application/json");
      }

      const res = await fetch(adresse, { method: methode, headers: enTetes, body: envoi, signal: AbortSignal.timeout(15_000) });
      const texte = await res.text();
      let donnees: unknown = null;
      try {
        donnees = texte ? JSON.parse(texte) : null;
      } catch {
        donnees = texte;
      }
      if (!res.ok) {
        return { envoyee: false, definitif: !passager(res.status), erreur: `Fournisseur : erreur ${res.status} ${texte.slice(0, 200)}` };
      }
      if (champSucces && String(lireChemin(donnees, champSucces)) !== valeurSucces) {
        return { envoyee: false, definitif: true, erreur: `Fournisseur : refusé ${texte.slice(0, 200)}` };
      }
      const reference = champReference ? lireChemin(donnees, champReference) : null;
      return { envoyee: true, reference: reference === null || reference === undefined ? null : String(reference) };
    },
  };
}

// ---------------------------------------------------------------------------
// WhatsApp Cloud API (Meta) — SQUELETTE, à vérifier à l'ouverture du compte
// ---------------------------------------------------------------------------
// À obtenir (compte WhatsApp Business validé, Meta Business Manager) :
//   WHATSAPP_META_JETON        jeton d'accès permanent (utilisateur système) : secret
//   WHATSAPP_META_NUMERO_ID    « Phone number ID » du numéro d'envoi
//   WHATSAPP_META_VERSION      version de l'API Graph (défaut v21.0)
//   WHATSAPP_META_MODELE_AVANT modèle approuvé pour le rappel avant l'échéance
//   WHATSAPP_META_MODELE_APRES modèle approuvé pour la relance après l'échéance
// Meta n'accepte un texte libre que dans les 24 h qui suivent un message du
// revendeur : une relance part donc avec un MODÈLE approuvé par Meta, un par
// langue (fr, ha ; le zarma n'existe pas chez Meta, le français le remplace).
// Paramètres attendus dans le corps du modèle, dans cet ordre :
//   avant : {{1}} revendeur, {{2}} commande, {{3}} montant, {{4}} échéance
//   après : {{1}} revendeur, {{2}} commande, {{3}} jours de retard, {{4}} reste à payer
// Une relance sans commande (texte libre du siège) n'a pas de modèle : elle
// passe « échouée » avec la raison, et le siège l'envoie en un clic.
const LANGUES_META: Record<RelanceAEnvoyer["langue"], string> = { fr: "fr", ha: "ha", dje: "fr" };

export function envoyeurMeta(): Envoyeur {
  const jeton = variable("WHATSAPP_META_JETON");
  const numeroId = variable("WHATSAPP_META_NUMERO_ID");
  if (!jeton || !numeroId) throw new Error("WHATSAPP_META_JETON ou WHATSAPP_META_NUMERO_ID manquante");
  const version = variable("WHATSAPP_META_VERSION") ?? "v21.0";
  const modeles = { avant: variable("WHATSAPP_META_MODELE_AVANT"), apres: variable("WHATSAPP_META_MODELE_APRES") };

  return {
    nom: "whatsapp meta",
    async envoyer(r) {
      const modele = r.avant_echeance ? modeles.avant : modeles.apres;
      if (!modele || !r.commande_numero) {
        return { envoyee: false, definitif: true, erreur: "Pas de modèle WhatsApp approuvé pour ce message : à envoyer en un clic" };
      }
      const textes = r.avant_echeance
        ? [r.revendeur_nom, r.commande_numero, texteMontant(r.reste_du ?? 0), texteDate(r.date_echeance)]
        : [r.revendeur_nom, r.commande_numero, String(r.jours_retard ?? 0), texteMontant(r.reste_du ?? 0)];

      const res = await fetch(`https://graph.facebook.com/${version}/${numeroId}/messages`, {
        method: "POST",
        headers: { authorization: `Bearer ${jeton}`, "content-type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: numeroInternational(r.destinataire),
          type: "template",
          template: {
            name: modele,
            language: { code: LANGUES_META[r.langue] },
            components: [{ type: "body", parameters: textes.map((text) => ({ type: "text", text })) }],
          },
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const donnees = (await res.json().catch(() => null)) as
        | { messages?: { id?: string }[]; error?: { message?: string; code?: number } }
        | null;
      if (!res.ok) {
        return {
          envoyee: false,
          definitif: !passager(res.status),
          erreur: `WhatsApp : ${donnees?.error?.message ?? `erreur ${res.status}`}`.slice(0, 300),
        };
      }
      // « Accepté » par Meta ne veut pas dire « lu » : la remise au revendeur
      // arrive plus tard par webhook (non branché ici).
      return { envoyee: true, reference: donnees?.messages?.[0]?.id ?? null };
    },
  };
}
