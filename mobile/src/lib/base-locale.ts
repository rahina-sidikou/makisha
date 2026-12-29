import * as Crypto from "expo-crypto";
import * as SQLite from "expo-sqlite";

/**
 * La base du téléphone (cahier, 3.12) : tout ce que fait le commercial y
 * est d'abord écrit, puis envoyé au siège dès qu'il y a du réseau.
 *  - `envois` : la file des enregistrements à envoyer, avec leur état ;
 *  - `cache`  : les données reçues du siège (profil, portefeuille, catalogue…).
 * Chaque envoi porte un identifiant créé sur le téléphone : envoyé deux
 * fois, il n'est créé qu'une fois côté siège.
 */

const SCHEMA = `
  pragma journal_mode = wal;
  create table if not exists envois (
    id text primary key not null,
    utilisateur text not null default '',
    type text not null,
    donnees text not null,
    cree_le text not null,
    statut text not null default 'en_attente',
    erreur text,
    tentatives integer not null default 0,
    envoye_le text
  );
  create index if not exists envois_statut on envois (statut, cree_le);
  create table if not exists cache (
    cle text primary key not null,
    valeur text not null,
    maj_le text not null
  );
`;

let base: SQLite.SQLiteDatabase | null = null;

/**
 * Ouvre la base une fois, au lancement. Toutes les lectures et écritures
 * sont asynchrones : l'écran ne se fige jamais pendant un accès, même sur
 * un téléphone d'entrée de gamme (et le navigateur, pour les essais, l'exige).
 */
export async function ouvrirBase() {
  if (base) return;
  const ouverte = await SQLite.openDatabaseAsync("makisha.db");
  await ouverte.execAsync(SCHEMA);
  // Bases créées avant le rattachement des envois à leur commercial.
  const colonnes = await ouverte.getAllAsync<{ name: string }>("pragma table_info(envois)");
  if (!colonnes.some((c) => c.name === "utilisateur")) {
    await ouverte.execAsync("alter table envois add column utilisateur text not null default ''");
  }
  // Les envois réussis de plus de 30 jours ne servent plus.
  await ouverte.runAsync(
    "delete from envois where statut = 'envoye' and envoye_le < ?",
    new Date(Date.now() - 30 * 86_400_000).toISOString(),
  );
  base = ouverte;
}

// Le commercial connecté : chaque envoi est à lui, et il ne voit que les siens.
let utilisateur = "";
export const definirUtilisateur = (id: string | null) => {
  utilisateur = id ?? "";
};

const db = () => {
  if (!base) throw new Error("La base du téléphone n'est pas encore ouverte");
  return base;
};

export type StatutEnvoi = "en_attente" | "envoye" | "erreur";

export interface Envoi {
  id: string;
  type: string;
  donnees: unknown;
  cree_le: string;
  statut: StatutEnvoi;
  erreur: string | null;
  tentatives: number;
  envoye_le: string | null;
}

type LigneEnvoi = Omit<Envoi, "donnees"> & { donnees: string };

const lireEnvoi = (l: LigneEnvoi): Envoi => ({ ...l, donnees: JSON.parse(l.donnees) as unknown });

export const nouvelId = () => Crypto.randomUUID();

/** Ajoute un enregistrement à envoyer ; il est gardé même sans réseau. */
export async function ajouterEnvoi(type: string, donnees: unknown, id: string = nouvelId()) {
  await db().runAsync(
    "insert into envois (id, utilisateur, type, donnees, cree_le) values (?, ?, ?, ?, ?)",
    id,
    utilisateur,
    type,
    JSON.stringify(donnees),
    new Date().toISOString(),
  );
  return id;
}

export const envoisAEnvoyer = async () =>
  (await db().getAllAsync<LigneEnvoi>("select * from envois where utilisateur = ? and statut = 'en_attente' order by cree_le", utilisateur)).map(lireEnvoi);

/** Ce qui n'est pas encore arrivé au siège (en attente ou en erreur). */
export const envoisNonArrives = async () =>
  (await db().getAllAsync<LigneEnvoi>("select * from envois where utilisateur = ? and statut <> 'envoye' order by cree_le", utilisateur)).map(lireEnvoi);

export const derniersEnvois = async (limite = 30) =>
  (await db().getAllAsync<LigneEnvoi>("select * from envois where utilisateur = ? order by cree_le desc limit ?", utilisateur, limite)).map(lireEnvoi);

export async function compterEnvois() {
  const lignes = await db().getAllAsync<{ statut: StatutEnvoi; nombre: number }>(
    "select statut, count(*) as nombre from envois where utilisateur = ? and (statut <> 'envoye' or envoye_le >= ?) group by statut",
    utilisateur,
    new Date(new Date().setHours(0, 0, 0, 0)).toISOString(),
  );
  const nombre = (s: StatutEnvoi) => lignes.find((l) => l.statut === s)?.nombre ?? 0;
  return { enAttente: nombre("en_attente"), envoyes: nombre("envoye"), erreurs: nombre("erreur") };
}

export async function marquerEnvoye(id: string) {
  await db().runAsync("update envois set statut = 'envoye', erreur = null, envoye_le = ?, tentatives = tentatives + 1 where id = ?", new Date().toISOString(), id);
}

/** Refus du siège : l'erreur reste visible, avec son explication. */
export async function marquerErreur(id: string, erreur: string) {
  await db().runAsync("update envois set statut = 'erreur', erreur = ?, tentatives = tentatives + 1 where id = ?", erreur, id);
}

/** Pas de réseau pendant l'envoi : il repartira plus tard. */
export async function compterTentative(id: string) {
  await db().runAsync("update envois set tentatives = tentatives + 1 where id = ?", id);
}

/** Une erreur réglée (ou à retenter) repasse en attente. */
export async function reessayerEnvoi(id: string) {
  await db().runAsync("update envois set statut = 'en_attente', erreur = null where id = ? and statut = 'erreur'", id);
}

export async function lireCache<T>(cle: string): Promise<T | null> {
  const ligne = await db().getFirstAsync<{ valeur: string }>("select valeur from cache where cle = ?", cle);
  return ligne ? (JSON.parse(ligne.valeur) as T) : null;
}

export async function ecrireCache(cle: string, valeur: unknown) {
  await db().runAsync(
    "insert into cache (cle, valeur, maj_le) values (?, ?, ?) on conflict (cle) do update set valeur = excluded.valeur, maj_le = excluded.maj_le",
    cle,
    JSON.stringify(valeur),
    new Date().toISOString(),
  );
}

/** À la déconnexion : les données du siège partent ; les envois en attente, jamais. */
export async function viderCache() {
  await db().runAsync("delete from cache");
}
