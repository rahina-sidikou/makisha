/**
 * Notifications des opérateurs Mobile Money (module 14, cahier 3.9).
 *
 * Adresse à donner à l'opérateur :
 *   https://<projet>.supabase.co/functions/v1/notification-mobile-money/<operateur>
 * (airtel, moov, orange, nita, ou generique). Déployée sans contrôle de
 * jeton Supabase (--no-verify-jwt) : c'est la signature de l'opérateur qui
 * fait foi. La notification est gardée telle quelle puis rapprochée de
 * l'encaissement « en attente » saisi par le commercial : tout correspond,
 * il est confirmé ; sinon le siège la voit dans la page Paiements.
 */
import { appelerBase, ErreurBase, messageErreur, reponse } from "../_partage/outils.ts";
import { OPERATEURS, secretDe } from "./operateurs.ts";

const TAILLE_MAX = 64 * 1024;

/** …/notification-mobile-money/airtel → airtel (ou ?operateur=airtel). */
function nomOperateur(req: Request): string | null {
  const url = new URL(req.url);
  const morceaux = url.pathname.split("/").filter(Boolean);
  const i = morceaux.indexOf("notification-mobile-money");
  return (i >= 0 ? morceaux[i + 1] : undefined)?.toLowerCase() ?? url.searchParams.get("operateur")?.toLowerCase() ?? null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return reponse(405, { erreur: "Méthode non permise" });

  // Opérateur inconnu ou pas encore branché : la même réponse, sans dire lequel.
  const nom = nomOperateur(req);
  const operateur = nom && Object.hasOwn(OPERATEURS, nom) ? OPERATEURS[nom] : undefined;
  const secret = operateur ? secretDe(operateur) : undefined;
  if (!nom || !operateur || !secret) return reponse(404, { erreur: "Inconnu" });
  if (!operateur.pret) return reponse(501, { erreur: "Adaptateur de cet opérateur à écrire (voir LISEZMOI.md)" });

  if (Number(req.headers.get("content-length") ?? 0) > TAILLE_MAX) return reponse(413, { erreur: "Trop long" });
  const corps = await req.text();
  if (corps.length > TAILLE_MAX) return reponse(413, { erreur: "Trop long" });

  if (!(await operateur.verifier(req, corps, secret))) return reponse(401, { erreur: "Signature invalide" });

  const notification = operateur.lire(corps);
  if (!notification) return reponse(400, { erreur: "Notification illisible" });
  // Transaction échouée ou annulée chez l'opérateur : rien à rapprocher.
  if (!notification.reussie) return reponse(200, { recu: true });

  let contenu: unknown;
  try {
    contenu = JSON.parse(corps);
  } catch {
    contenu = { texte: corps };
  }

  try {
    await appelerBase("fn_recevoir_notification_mobile_money", {
      p: {
        operateur: nom,
        identifiant_operateur: notification.identifiant,
        mode_code: operateur.modeCode ?? notification.modeCode ?? null,
        reference_transaction: notification.reference,
        montant: notification.montant,
        telephone: notification.telephone,
        effectuee_le: notification.effectueeLe,
        contenu,
      },
    });
  } catch (erreur) {
    // Mode inconnu, montant invalide… : la renvoyer n'y changerait rien.
    if (erreur instanceof ErreurBase && erreur.statut === 400) {
      console.error(`notification-mobile-money (${nom}) refusée :`, erreur.message);
      return reponse(400, { erreur: "Notification refusée" });
    }
    // Panne : l'opérateur renverra la notification, rien n'est perdu.
    console.error(`notification-mobile-money (${nom}) :`, messageErreur(erreur));
    return reponse(500, { erreur: "Notification non enregistrée, à renvoyer" });
  }
  return reponse(200, { recu: true });
});
