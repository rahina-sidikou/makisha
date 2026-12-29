import i18n, { estLangue } from "@/i18n";
import { definirUtilisateur, ecrireCache, lireCache, viderCache } from "@/lib/base-locale";
import { estErreurReseau, supabase } from "@/lib/supabase";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/**
 * Connexion des commerciaux (cahier, 2.2 et 5.2) : téléphone et mot de
 * passe ; le réseau n'est nécessaire qu'à la première connexion. Un compte
 * désactivé verrouille l'application dès qu'elle retrouve le réseau.
 */

export interface Profil {
  id: string;
  nom_complet: string;
  telephone: string | null;
  code_agent: string | null;
  langue: string;
  zone_id: string | null;
  zone_nom: string | null;
  role: string;
  actif: boolean;
  supprime: boolean;
  mot_de_passe_provisoire: boolean;
}

type Etat = "chargement" | "deconnecte" | "verrouille" | "connecte";
export type EchecConnexion = "identifiants" | "reseau" | "pasCommercial" | "desactive" | "inconnu";

interface ContexteAuth {
  etat: Etat;
  profil: Profil | null;
  seConnecter: (telephone: string, motDePasse: string) => Promise<EchecConnexion | null>;
  changerMotDePasse: (motDePasse: string) => Promise<"reseau" | "echec" | null>;
  seDeconnecter: () => Promise<void>;
  /** Relit le profil au siège (au retour du réseau) ; verrouille un compte désactivé. */
  rafraichirProfil: () => Promise<void>;
  appliquerLangue: (langue: string) => void;
}

const Contexte = createContext<ContexteAuth | null>(null);
const CLE_PROFIL = "profil";

/** 90 00 00 01, +227 90 00 00 01 → 22790000001 (comme au siège). */
export const normaliserTelephone = (saisie: string) => {
  const chiffres = saisie.replace(/\D/g, "");
  return chiffres.length === 8 ? `227${chiffres}` : chiffres;
};

async function lireProfil(id: string): Promise<Profil | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, nom_complet, telephone, code_agent, langue, role, actif, deleted_at, mot_de_passe_provisoire, zone_id, zones(nom)")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d = data as unknown as Omit<Profil, "zone_nom" | "supprime"> & { deleted_at: string | null; zones: { nom: string } | null };
  return {
    id: d.id,
    nom_complet: d.nom_complet,
    telephone: d.telephone,
    code_agent: d.code_agent,
    langue: d.langue,
    zone_id: d.zone_id ?? null,
    zone_nom: d.zones?.nom ?? null,
    role: d.role,
    actif: d.actif,
    supprime: d.deleted_at !== null,
    mot_de_passe_provisoire: d.mot_de_passe_provisoire,
  };
}

const utilisable = (p: Profil) => p.role === "commercial" && p.actif && !p.supprime;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [etat, setEtat] = useState<Etat>("chargement");
  const [profil, setProfil] = useState<Profil | null>(null);

  const appliquerLangue = useCallback((langue: string) => {
    if (estLangue(langue)) void i18n.changeLanguage(langue);
  }, []);

  const garder = useCallback(
    async (p: Profil) => {
      definirUtilisateur(p.id);
      await ecrireCache(CLE_PROFIL, p);
      setProfil(p);
      appliquerLangue((await lireCache<string>("langue")) ?? p.langue);
    },
    [appliquerLangue],
  );

  // Au lancement : la session et le profil gardés dans le téléphone suffisent.
  useEffect(() => {
    void (async () => {
      const { data } = await supabase.auth.getSession();
      const enregistre = await lireCache<Profil>(CLE_PROFIL);
      if (data.session && enregistre && enregistre.id === data.session.user.id) {
        await garder(enregistre);
        setEtat(utilisable(enregistre) ? "connecte" : "verrouille");
      } else {
        setEtat("deconnecte");
      }
    })();
  }, [garder]);

  // Session fermée par le serveur (mot de passe changé, compte retiré) : retour à la connexion.
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((evenement) => {
      if (evenement === "SIGNED_OUT") {
        definirUtilisateur(null);
        setProfil(null);
        setEtat("deconnecte");
      }
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const rafraichirProfil = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    if (!data.session) return;
    try {
      const p = await lireProfil(data.session.user.id);
      if (!p) return;
      await garder(p);
      if (!utilisable(p)) setEtat("verrouille");
    } catch {
      // Sans réseau, on garde le profil connu.
    }
  }, [garder]);

  const seConnecter = useCallback(
    async (telephone: string, motDePasse: string): Promise<EchecConnexion | null> => {
      const { data, error } = await supabase.auth.signInWithPassword({ phone: normaliserTelephone(telephone), password: motDePasse });
      if (error || !data.user) {
        if (error && estErreurReseau(error)) return "reseau";
        return error?.status === 400 ? "identifiants" : "inconnu";
      }
      try {
        const p = await lireProfil(data.user.id);
        if (!p || p.role !== "commercial") {
          await supabase.auth.signOut();
          return "pasCommercial";
        }
        if (!p.actif || p.supprime) {
          await supabase.auth.signOut();
          return "desactive";
        }
        await garder(p);
        setEtat("connecte");
        return null;
      } catch (e) {
        await supabase.auth.signOut();
        return estErreurReseau(e) ? "reseau" : "inconnu";
      }
    },
    [garder],
  );

  const changerMotDePasse = useCallback(
    async (motDePasse: string) => {
      const { error } = await supabase.auth.updateUser({ password: motDePasse });
      if (error) return estErreurReseau(error) ? ("reseau" as const) : ("echec" as const);
      await rafraichirProfil();
      return null;
    },
    [rafraichirProfil],
  );

  const seDeconnecter = useCallback(async () => {
    await supabase.auth.signOut({ scope: "local" });
    await viderCache();
    definirUtilisateur(null);
    setProfil(null);
    setEtat("deconnecte");
  }, []);

  const valeur = useMemo(
    () => ({ etat, profil, seConnecter, changerMotDePasse, seDeconnecter, rafraichirProfil, appliquerLangue }),
    [etat, profil, seConnecter, changerMotDePasse, seDeconnecter, rafraichirProfil, appliquerLangue],
  );
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useAuth() {
  const c = useContext(Contexte);
  if (!c) throw new Error("useAuth hors de AuthProvider");
  return c;
}
