/** Adresses des pages du tableau de bord. */
export const paths = {
  vueEnsemble: "/",
  carte: "/carte",
  alertes: "/alertes",
  commerciaux: "/commerciaux",
  revendeurs: "/revendeurs",
  tournees: "/tournees",
  commandes: "/commandes",
  catalogue: "/catalogue",
  promotions: "/promotions",
  stockEtat: "/stock/etat",
  stockMouvements: "/stock/mouvements",
  stockLots: "/stock/lots",
  entrepots: "/stock/entrepots",
  stockInventaire: "/stock/inventaire",
  paiements: "/paiements",
  creances: "/creances",
  relances: "/relances",
  rapports: "/rapports",
  utilisateurs: "/administration/utilisateurs",
  zones: "/administration/zones",
  modesPaiement: "/administration/modes-de-paiement",
  reglages: "/administration/reglages",
  journal: "/administration/journal",
  corbeille: "/administration/corbeille",
  profil: "/profil",
  connexion: "/connexion",
  motDePasseOublie: "/mot-de-passe-oublie",
  nouveauMotDePasse: "/nouveau-mot-de-passe",
  releve: "/releve",
} as const;

/** Fiche d'un commercial. */
export const commercialPath = (id: string) => `${paths.commerciaux}/${id}`;

/** Fiche d'un revendeur. */
export const revendeurPath = (id: string) => `${paths.revendeurs}/${id}`;

/** Commandes : saisie au bureau, fiche, modification et documents imprimables. */
export const commandeNouvellePath = `${paths.commandes}/nouvelle`;
export const commandePath = (id: string) => `${paths.commandes}/${id}`;
export const commandeModifierPath = (id: string) => `${paths.commandes}/${id}/modifier`;
export const commandeDocumentPath = (id: string, type: "devis" | "bon-de-livraison" | "facture") =>
  `${paths.commandes}/${id}/document/${type}`;

/** État des stocks d'un entrepôt, mouvements d'un endroit (entrepôt, commercial, revendeur). */
export const stockEntrepotPath = (id: string) => `${paths.stockEtat}?ou=${id}`;
export const mouvementsPath = (id: string) => `${paths.stockMouvements}?ou=${id}`;

/** Tournées : saisie, fiche, modification ; livraisons (onglet de la même page). */
export const tourneeNouvellePath = `${paths.tournees}/nouvelle`;
export const tourneePath = (id: string) => `${paths.tournees}/${id}`;
export const tourneeModifierPath = (id: string) => `${paths.tournees}/${id}/modifier`;
export const livraisonsPath = `${paths.tournees}?vue=livraisons`;

/** Reçu imprimable d'un encaissement. */
export const recuPath = (id: string) => `${paths.paiements}/${id}/recu`;

/** Relevé d'un revendeur, page publique ouverte avec son lien secret. */
export const relevePath = (jeton: string) => `${paths.releve}/${jeton}`;
