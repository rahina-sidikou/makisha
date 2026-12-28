import { supabase } from "@/lib/supabase";

/**
 * Rapports (cahier, 6.1). Chaque rapport est calculé par la base ; ici on
 * choisit ses colonnes et on calcule les taux. Le même tableau sert à
 * l'écran, à l'impression (PDF) et à l'export Excel.
 */

export const RAPPORTS = ["ventes", "marges", "commerciaux", "zones", "saisonnalite", "creances", "stock", "terrain", "prevision"] as const;
export type CleRapport = (typeof RAPPORTS)[number];

export const AXES = ["mois", "semaine", "jour", "produit", "categorie", "region", "commercial", "revendeur"] as const;
export type Axe = (typeof AXES)[number];

/** Jours sans visite au-delà desquels un revendeur compte comme « non visité ». */
export const JOURS_NON_VISITE = 30;

export interface ParametresRapport {
  rapport: CleRapport;
  debut: string;
  fin: string;
  axe: Axe;
  niveau: "region" | "departement";
  annee: number;
  region: string;
  commercial: string;
  produit: string;
}

/** Les filtres dont chaque rapport se sert. */
export const FILTRES_RAPPORT: Record<
  CleRapport,
  { periode: boolean; axe?: boolean; niveau?: boolean; annee?: boolean; region: boolean; commercial: boolean; produit: boolean }
> = {
  ventes: { periode: true, axe: true, region: true, commercial: true, produit: true },
  marges: { periode: true, axe: true, region: true, commercial: true, produit: true },
  commerciaux: { periode: true, region: true, commercial: true, produit: false },
  zones: { periode: true, niveau: true, region: false, commercial: true, produit: false },
  saisonnalite: { periode: false, annee: true, region: true, commercial: true, produit: true },
  creances: { periode: true, region: true, commercial: true, produit: false },
  stock: { periode: true, region: false, commercial: false, produit: true },
  terrain: { periode: true, region: true, commercial: true, produit: false },
  prevision: { periode: false, region: true, commercial: false, produit: true },
};

export type Format =
  | "texte"
  | "montant"
  | "nombre"
  | "pourcentage"
  | "evolution"
  | "jour"
  | "semaine"
  | "mois"
  | "moisNumero"
  | "motifs";

export interface Colonne {
  cle: string;
  format: Format;
  /** Clé du titre dans rapports.colonnes (par défaut : la clé de la colonne). */
  titre?: string;
  titreParams?: Record<string, string | number>;
  /** Valeur vide : « Bureau », « Sans région »… (clé dans rapports.vide). */
  vide?: "bureau" | "sansRegion" | "sansCategorie";
}

export type Ligne = Record<string, unknown>;

export interface Tableau {
  colonnes: Colonne[];
  lignes: Ligne[];
  total: Ligne | null;
  /** Remarque sous le tableau (clé dans rapports.notes). */
  note: "coutManquant" | null;
}

const n = (v: unknown) => (v === null || v === undefined ? 0 : Number(v));
const taux = (part: number, tout: number) => (tout > 0 ? (part / tout) * 100 : null);
const somme = (lignes: Ligne[], cle: string) => lignes.reduce((s, l) => s + n(l[cle]), 0);
const uuid = (v: string) => (v ? v : null);

async function appeler(fonction: string, params: Record<string, unknown>): Promise<unknown> {
  const { data, error } = await supabase.rpc(fonction, params);
  if (error) throw error;
  return data;
}

export async function chargerRapport(cle: string): Promise<Tableau> {
  const p = JSON.parse(cle) as ParametresRapport;
  const periode = { p_debut: p.debut, p_fin: p.fin };

  switch (p.rapport) {
    case "ventes":
    case "marges": {
      const lignes = (await appeler("rapport_ventes", {
        ...periode,
        p_axe: p.axe,
        p_region: uuid(p.region),
        p_commercial: uuid(p.commercial),
        p_produit: uuid(p.produit),
      })) as Ligne[];
      const temps = p.axe === "jour" || p.axe === "semaine" || p.axe === "mois" ? p.axe : null;
      const premiere: Colonne = temps
        ? { cle: "cle", format: temps, titre: `axe.${p.axe}` }
        : { cle: "libelle", format: "texte", titre: `axe.${p.axe}`, vide: p.axe === "commercial" ? "bureau" : p.axe === "region" ? "sansRegion" : "sansCategorie" };
      const ca = somme(lignes, "ca");
      if (p.rapport === "ventes") {
        const quantites = p.axe === "produit" || p.produit !== "";
        // Une commande peut contenir plusieurs produits : par produit, le total des commandes n'a pas de sens.
        const commandes = p.axe === "produit" || p.axe === "categorie" ? null : somme(lignes, "commandes");
        const avecPart = lignes.map((l) => ({ ...l, part: taux(n(l.ca), ca) }));
        return {
          colonnes: [
            premiere,
            { cle: "commandes", format: "nombre" },
            ...(quantites ? [{ cle: "quantite", format: "nombre" } as Colonne, { cle: "unite", format: "texte" } as Colonne] : []),
            { cle: "ca", format: "montant" },
            { cle: "part", format: "pourcentage" },
          ],
          lignes: avecPart,
          total: lignes.length > 0 ? { commandes, quantite: p.produit ? somme(lignes, "quantite") : null, ca, part: 100 } : null,
          note: null,
        };
      }
      const avecTaux = lignes.map((l) => ({ ...l, taux: taux(n(l.marge), n(l.ca_avec_cout)) }));
      const marge = somme(lignes, "marge");
      return {
        colonnes: [
          premiere,
          { cle: "ca", format: "montant" },
          { cle: "cout", format: "montant" },
          { cle: "marge", format: "montant" },
          { cle: "taux", format: "pourcentage", titre: "tauxMarge" },
        ],
        lignes: avecTaux,
        total: lignes.length > 0 ? { ca, cout: somme(lignes, "cout"), marge, taux: taux(marge, somme(lignes, "ca_avec_cout")) } : null,
        note: lignes.some((l) => l.cout_manquant) ? "coutManquant" : null,
      };
    }

    case "commerciaux": {
      const lignes = ((await appeler("rapport_commerciaux", {
        ...periode,
        p_region: uuid(p.region),
        p_commercial: uuid(p.commercial),
      })) as Ligne[]).map((l) => ({
        ...l,
        realisation: l.objectif ? taux(n(l.ca_objectif), n(l.objectif)) : null,
        taux_visites: taux(n(l.visites_commande), n(l.visites)),
      }));
      const total = {
        ca: somme(lignes, "ca"),
        objectif: somme(lignes, "objectif") || null,
        commandes: somme(lignes, "commandes"),
        visites: somme(lignes, "visites"),
        nouveaux_revendeurs: somme(lignes, "nouveaux_revendeurs"),
        encaissements: somme(lignes, "encaissements"),
      };
      return {
        colonnes: [
          { cle: "nom", format: "texte", titre: "commercial" },
          { cle: "zone", format: "texte" },
          { cle: "ca", format: "montant" },
          { cle: "objectif", format: "montant" },
          { cle: "realisation", format: "pourcentage" },
          { cle: "commandes", format: "nombre" },
          { cle: "visites", format: "nombre" },
          { cle: "taux_visites", format: "pourcentage" },
          { cle: "nouveaux_revendeurs", format: "nombre" },
          { cle: "encaissements", format: "montant" },
        ],
        lignes,
        total: lignes.length > 0
          ? { ...total, realisation: total.objectif ? taux(somme(lignes, "ca_objectif"), total.objectif) : null, taux_visites: taux(somme(lignes, "visites_commande"), total.visites) }
          : null,
        note: null,
      };
    }

    case "zones": {
      const lignes = ((await appeler("rapport_zones", { ...periode, p_niveau: p.niveau, p_commercial: uuid(p.commercial) })) as Ligne[]).map(
        (l) => ({ ...l, taux_visites: taux(n(l.visites_commande), n(l.visites)) }),
      );
      return {
        colonnes: [
          { cle: "nom", format: "texte", titre: p.niveau === "region" ? "axe.region" : "departement" },
          ...(p.niveau === "departement" ? [{ cle: "region", format: "texte" } as Colonne] : []),
          { cle: "revendeurs_total", format: "nombre" },
          { cle: "revendeurs_actifs", format: "nombre" },
          { cle: "nouveaux_revendeurs", format: "nombre" },
          { cle: "ca", format: "montant" },
          { cle: "commandes", format: "nombre" },
          { cle: "visites", format: "nombre" },
          { cle: "taux_visites", format: "pourcentage" },
          { cle: "encaissements", format: "montant" },
        ],
        lignes,
        total: lignes.length > 0
          ? Object.fromEntries(
              ["revendeurs_total", "revendeurs_actifs", "nouveaux_revendeurs", "ca", "commandes", "visites", "encaissements"].map((c) => [c, somme(lignes, c)]),
            )
          : null,
        note: null,
      };
    }

    case "saisonnalite": {
      const lignes = ((await appeler("rapport_saisonnalite", {
        p_annee: p.annee,
        p_region: uuid(p.region),
        p_commercial: uuid(p.commercial),
        p_produit: uuid(p.produit),
      })) as Ligne[]).map((l) => ({
        ...l,
        evolution: n(l.ca_precedente) > 0 ? ((n(l.ca) - n(l.ca_precedente)) / n(l.ca_precedente)) * 100 : null,
      }));
      const caTotal = somme(lignes, "ca");
      const caAvant = somme(lignes, "ca_precedente");
      return {
        colonnes: [
          { cle: "mois", format: "moisNumero" },
          { cle: "ca_precedente", format: "montant", titre: "caAnnee", titreParams: { annee: p.annee - 1 } },
          { cle: "ca", format: "montant", titre: "caAnnee", titreParams: { annee: p.annee } },
          { cle: "evolution", format: "evolution" },
          ...(p.produit
            ? [
                { cle: "quantite_precedente", format: "nombre", titre: "quantiteAnnee", titreParams: { annee: p.annee - 1 } } as Colonne,
                { cle: "quantite", format: "nombre", titre: "quantiteAnnee", titreParams: { annee: p.annee } } as Colonne,
              ]
            : []),
        ],
        lignes,
        total: {
          ca_precedente: caAvant,
          ca: caTotal,
          evolution: caAvant > 0 ? ((caTotal - caAvant) / caAvant) * 100 : null,
          quantite_precedente: somme(lignes, "quantite_precedente"),
          quantite: somme(lignes, "quantite"),
        },
        note: null,
      };
    }

    case "creances": {
      const lignes = ((await appeler("rapport_creances", { ...periode, p_region: uuid(p.region), p_commercial: uuid(p.commercial) })) as Ligne[]).map(
        (l) => ({ ...l, recouvrement: taux(n(l.paye), n(l.facture)) }),
      );
      const cles = ["facture", "paye", "total_du", "a_echoir", "retard_30", "retard_60", "retard_90", "retard_plus"];
      const total = Object.fromEntries(cles.map((c) => [c, somme(lignes, c)]));
      return {
        colonnes: [
          { cle: "nom", format: "texte", titre: "axe.revendeur" },
          { cle: "commercial", format: "texte" },
          { cle: "facture", format: "montant" },
          { cle: "paye", format: "montant" },
          { cle: "recouvrement", format: "pourcentage" },
          { cle: "total_du", format: "montant" },
          { cle: "a_echoir", format: "montant" },
          { cle: "retard_30", format: "montant" },
          { cle: "retard_60", format: "montant" },
          { cle: "retard_90", format: "montant" },
          { cle: "retard_plus", format: "montant" },
        ],
        lignes,
        total: lignes.length > 0 ? { ...total, recouvrement: taux(total.paye, total.facture) } : null,
        note: null,
      };
    }

    case "stock": {
      const jours = Math.max(1, (Date.parse(p.fin) - Date.parse(p.debut)) / 86_400_000 + 1);
      const lignes = ((await appeler("rapport_stock", { ...periode, p_produit: uuid(p.produit) })) as Ligne[]).map((l) => ({
        ...l,
        // Combien de jours le stock tient au rythme des sorties de la période.
        couverture: n(l.sorties) > 0 ? Math.round(n(l.total) / (n(l.sorties) / jours)) : null,
      }));
      return {
        colonnes: [
          { cle: "nom", format: "texte", titre: "axe.produit" },
          { cle: "unite", format: "texte" },
          { cle: "entrepot", format: "nombre" },
          { cle: "commerciaux", format: "nombre", titre: "stockCommerciaux" },
          { cle: "total", format: "nombre", titre: "stockTotal" },
          { cle: "valeur", format: "montant" },
          { cle: "sorties", format: "nombre" },
          { cle: "couverture", format: "nombre" },
          { cle: "lots_proches", format: "nombre" },
          { cle: "pertes", format: "nombre" },
          { cle: "pertes_valeur", format: "montant" },
        ],
        lignes,
        total: lignes.length > 0 ? { valeur: somme(lignes, "valeur"), lots_proches: somme(lignes, "lots_proches"), pertes_valeur: somme(lignes, "pertes_valeur") } : null,
        note: null,
      };
    }

    case "terrain": {
      const lignes = (await appeler("rapport_terrain", {
        ...periode,
        p_region: uuid(p.region),
        p_commercial: uuid(p.commercial),
        p_jours: JOURS_NON_VISITE,
      })) as Ligne[];
      const cles = ["jours", "visites", "points_de_vente", "confirmes", "non_confirmes", "sans_resultat", "portefeuille", "non_visites"];
      return {
        colonnes: [
          { cle: "nom", format: "texte", titre: "commercial" },
          { cle: "jours", format: "nombre" },
          { cle: "debut_moyen", format: "texte" },
          { cle: "fin_moyenne", format: "texte" },
          { cle: "visites", format: "nombre" },
          { cle: "points_de_vente", format: "nombre" },
          { cle: "confirmes", format: "nombre" },
          { cle: "non_confirmes", format: "nombre" },
          { cle: "sans_resultat", format: "nombre" },
          { cle: "motifs", format: "motifs" },
          { cle: "duree_moyenne", format: "nombre" },
          { cle: "portefeuille", format: "nombre" },
          { cle: "non_visites", format: "nombre", titreParams: { jours: JOURS_NON_VISITE } },
        ],
        lignes,
        total: lignes.length > 0 ? Object.fromEntries(cles.map((c) => [c, somme(lignes, c)])) : null,
        note: null,
      };
    }

    case "prevision": {
      const data = (await appeler("rapport_prevision", { p_region: uuid(p.region), p_produit: uuid(p.produit) })) as {
        mois: string[];
        lignes: Ligne[];
      };
      const lignes = data.lignes.map((l) => {
        const q = (l.quantites as number[] | null) ?? [];
        return {
          ...l,
          m1: q[0] ?? 0,
          m2: q[1] ?? 0,
          m3: q[2] ?? 0,
          tendance: l.tendance === null ? null : (n(l.tendance) - 1) * 100,
        };
      });
      return {
        colonnes: [
          { cle: "nom", format: "texte", titre: "axe.produit" },
          { cle: "unite", format: "texte" },
          ...data.mois.map((m, i) => ({ cle: `m${i + 1}`, format: "nombre", titre: "prevuPour", titreParams: { mois: m } }) as Colonne),
          { cle: "tendance", format: "evolution" },
        ],
        lignes,
        total: null,
        note: null,
      };
    }
  }
}

/** Les listes des filtres : régions, commerciaux, produits. */
export async function chargerListesRapports() {
  const [regions, commerciaux, produits] = await Promise.all([
    supabase.from("zones").select("id, nom").eq("niveau", "region").order("nom"),
    supabase.from("profiles").select("id, nom_complet").eq("role", "commercial").is("deleted_at", null).order("nom_complet"),
    supabase.from("produits").select("id, nom").is("deleted_at", null).order("nom"),
  ]);
  for (const r of [regions, commerciaux, produits]) if (r.error) throw r.error;
  return {
    regions: regions.data as { id: string; nom: string }[],
    commerciaux: commerciaux.data as { id: string; nom_complet: string }[],
    produits: produits.data as { id: string; nom: string }[],
  };
}
