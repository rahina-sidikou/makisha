/**
 * Outils communs aux fonctions Edge de Makisha (module 14) : lecture des
 * secrets, appel de la base avec le rôle service_role, comparaison sûre
 * de secrets et signatures HMAC.
 *
 * Les secrets viennent uniquement de Deno.env (secrets des fonctions
 * Supabase) : jamais du dépôt, jamais des applications (cahier, 7.3).
 * SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont fournis par Supabase.
 */

/** Une variable d'environnement, ou undefined si elle est absente ou vide. */
export function variable(nom: string): string | undefined {
  const valeur = Deno.env.get(nom)?.trim();
  return valeur ? valeur : undefined;
}

export function reponse(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), {
    status: statut,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

/** Le message d'une erreur, sans jamais y mettre de secret. */
export const messageErreur = (erreur: unknown) => (erreur instanceof Error ? erreur.message : String(erreur));

/** Refus de la base, avec le code HTTP rendu par l'API (400 : données refusées par ses règles). */
export class ErreurBase extends Error {
  statut: number;
  constructor(message: string, statut: number) {
    super(message);
    this.statut = statut;
  }
}

/** Appelle une fonction SQL (RPC) de la base avec le rôle service_role. */
export async function appelerBase<T>(fonction: string, parametres: Record<string, unknown>): Promise<T> {
  const url = variable("SUPABASE_URL");
  const cle = variable("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !cle) throw new Error("SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY manquante");

  const entetes: Record<string, string> = { apikey: cle, "content-type": "application/json" };
  // Les anciennes clés sont des jetons JWT ; les nouvelles (sb_secret_…) passent par « apikey » seulement.
  if (!cle.startsWith("sb_")) entetes.authorization = `Bearer ${cle}`;

  const res = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/${fonction}`, {
    method: "POST",
    headers: entetes,
    body: JSON.stringify(parametres),
    signal: AbortSignal.timeout(20_000),
  });
  const texte = await res.text();
  if (!res.ok) throw new ErreurBase(`Base : ${fonction} refusée (${res.status}) ${texte.slice(0, 300)}`, res.status);
  return (texte ? JSON.parse(texte) : null) as T;
}

const encodeur = new TextEncoder();

/** Compare deux textes en temps constant (la durée ne dit rien du secret). */
export function egaux(a: string, b: string): boolean {
  const x = encodeur.encode(a);
  const y = encodeur.encode(b);
  let difference = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) difference |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return difference === 0;
}

/**
 * L'appel porte-t-il « Authorization: Bearer <secret> » ? null si la
 * variable du secret n'est pas définie (fonction pas encore configurée).
 */
export function appelAutorise(req: Request, nomVariable: string): boolean | null {
  const secret = variable(nomVariable);
  if (!secret) return null;
  const recu = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1]?.trim() ?? "";
  return egaux(recu, secret);
}

export async function hmacSha256(secret: string, message: string): Promise<Uint8Array> {
  const cle = await crypto.subtle.importKey("raw", encodeur.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cle, encodeur.encode(message)));
}

export const enHex = (octets: Uint8Array) => Array.from(octets, (o) => o.toString(16).padStart(2, "0")).join("");
export const enBase64 = (octets: Uint8Array) => btoa(String.fromCharCode(...octets));

/**
 * Vrai si la signature reçue est le HMAC-SHA256 du message avec ce secret.
 * Acceptée en hexadécimal ou en base64, avec ou sans « sha256= » devant.
 */
export async function signatureValide(secret: string, message: string, recue: string | null): Promise<boolean> {
  if (!recue) return false;
  const attendue = await hmacSha256(secret, message);
  const brute = recue.trim().replace(/^sha256=/i, "");
  return egaux(brute.toLowerCase(), enHex(attendue)) || egaux(brute, enBase64(attendue));
}

/** Numéro avec l'indicatif : 90 12 34 56 → 22790123456 (Niger : 8 chiffres). */
export function numeroInternational(telephone: string): string {
  const chiffres = telephone.replace(/\D/g, "");
  return chiffres.length === 8 ? `227${chiffres}` : chiffres;
}

/** 92 500 FCFA, comme les messages préparés par la base. */
export const texteMontant = (montant: number) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(Math.round(montant)).replace(/\s/g, " ")} FCFA`;

/** 2026-12-28 → 28/12/2026 */
export const texteDate = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—");
