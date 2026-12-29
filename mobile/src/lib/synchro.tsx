import { useAuth } from "@/lib/auth";
import {
  compterEnvois,
  compterTentative,
  ecrireCache,
  envoisAEnvoyer,
  lireCache,
  marquerEnvoye,
  marquerErreur,
} from "@/lib/base-locale";
import { ENVOYEURS } from "@/lib/envoyeurs";
import { estErreurReseau } from "@/lib/supabase";
import { telechargerTerrain } from "@/lib/terrain";
import { telechargerVente } from "@/lib/vente";
import NetInfo from "@react-native-community/netinfo";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";

/**
 * Synchronisation (cahier, 3.12) : automatique dès que le réseau revient,
 * et à la demande. Chaque envoi part dans l'ordre où il a été fait ; un
 * refus du siège reste affiché avec son explication ; sans réseau, l'envoi
 * attend. Un envoi déjà reçu par le siège (doublon) compte comme envoyé.
 */

const CLE_DERNIERE = "derniere_synchro";
const INTERVALLE_MS = 5 * 60_000;

interface ContexteSynchro {
  enLigne: boolean;
  enCours: boolean;
  compteurs: { enAttente: number; envoyes: number; erreurs: number };
  derniere: string | null;
  synchroniser: () => Promise<void>;
  /** À appeler après chaque ajout dans la file : met à jour les compteurs et tente l'envoi. */
  signaler: () => void;
  version: number;
}

const Contexte = createContext<ContexteSynchro | null>(null);

export function SynchroProvider({ children }: { children: ReactNode }) {
  const { etat, profil, rafraichirProfil } = useAuth();
  const agentId = profil?.id ?? null;
  const codeAgent = profil?.code_agent ?? null;
  const [enLigne, setEnLigne] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [compteurs, setCompteurs] = useState({ enAttente: 0, envoyes: 0, erreurs: 0 });
  const [derniere, setDerniere] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const verrou = useRef(false);
  const enLigneRef = useRef(false);

  const relire = useCallback(async () => {
    setCompteurs(await compterEnvois());
    setVersion((v) => v + 1);
  }, []);

  // Au lancement : ce qui attend déjà dans le téléphone.
  useEffect(() => {
    void relire();
    void lireCache<string>(CLE_DERNIERE).then(setDerniere);
  }, [relire]);

  const synchroniser = useCallback(async () => {
    if (verrou.current || !enLigneRef.current || etat !== "connecte") return;
    verrou.current = true;
    setEnCours(true);
    try {
      for (const envoi of await envoisAEnvoyer()) {
        const envoyer = ENVOYEURS[envoi.type];
        if (!envoyer) {
          await marquerErreur(envoi.id, `Type inconnu : ${envoi.type}`);
          continue;
        }
        try {
          const { error } = await envoyer(envoi.donnees as never, envoi);
          if (!error || error.code === "23505") await marquerEnvoye(envoi.id);
          else if (estErreurReseau(error)) {
            await compterTentative(envoi.id);
            break;
          } else await marquerErreur(envoi.id, error.message);
        } catch (e) {
          if (estErreurReseau(e)) {
            await compterTentative(envoi.id);
            break;
          }
          await marquerErreur(envoi.id, e instanceof Error ? e.message : String(e));
        }
      }
      await rafraichirProfil();
      // Puis ce que le siège a préparé : portefeuille, tournée, journée, visites.
      // (Sans réseau en cours de route, on garde ce qu'on a.)
      if (agentId) {
        await telechargerTerrain(agentId).catch(() => undefined);
        await telechargerVente({ id: agentId, code_agent: codeAgent }).catch(() => undefined);
      }
      const maintenant = new Date().toISOString();
      await ecrireCache(CLE_DERNIERE, maintenant);
      setDerniere(maintenant);
    } finally {
      verrou.current = false;
      setEnCours(false);
      await relire();
    }
  }, [etat, agentId, codeAgent, rafraichirProfil, relire]);

  // Le réseau revient : on envoie.
  useEffect(
    () =>
      NetInfo.addEventListener((reseau) => {
        const connecte = Boolean(reseau.isConnected && reseau.isInternetReachable !== false);
        const revenu = connecte && !enLigneRef.current;
        enLigneRef.current = connecte;
        setEnLigne(connecte);
        if (revenu) void synchroniser();
      }),
    [synchroniser],
  );

  // L'application revient à l'écran, et toutes les 5 minutes.
  useEffect(() => {
    const abonnement = AppState.addEventListener("change", (e) => e === "active" && void synchroniser());
    const minuterie = setInterval(() => void synchroniser(), INTERVALLE_MS);
    return () => {
      abonnement.remove();
      clearInterval(minuterie);
    };
  }, [synchroniser]);

  // Juste connecté : premier envoi et lecture du profil.
  useEffect(() => {
    if (etat === "connecte") void synchroniser();
  }, [etat, synchroniser]);

  const signaler = useCallback(() => {
    void relire().then(() => synchroniser());
  }, [relire, synchroniser]);

  const valeur = useMemo(
    () => ({ enLigne, enCours, compteurs, derniere, synchroniser, signaler, version }),
    [enLigne, enCours, compteurs, derniere, synchroniser, signaler, version],
  );
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

export function useSynchro() {
  const c = useContext(Contexte);
  if (!c) throw new Error("useSynchro hors de SynchroProvider");
  return c;
}
