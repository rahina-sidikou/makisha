import { createClient } from "@supabase/supabase-js";
import { AppState, Platform } from "react-native";

// Sur le téléphone, la session est gardée dans sa base ; le navigateur (essais) a la sienne.
if (Platform.OS !== "web") require("expo-sqlite/localStorage/install");

/**
 * Connexion au serveur Makisha. L'adresse et la clé publique viennent de
 * `.env.local` (jamais de clé secrète dans l'application, cahier 7.3).
 * La session reste dans le téléphone : l'application s'ouvre sans réseau.
 */
const url = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
const cle = process.env.EXPO_PUBLIC_SUPABASE_KEY ?? "";

export const supabase = createClient(url, cle, {
  auth: {
    storage: localStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
});

// La session ne se renouvelle que quand l'application est à l'écran.
AppState.addEventListener("change", (etat) => {
  if (etat === "active") void supabase.auth.startAutoRefresh();
  else void supabase.auth.stopAutoRefresh();
});

/** Une erreur de réseau (pas de réponse du serveur), à distinguer d'un refus. */
export const estErreurReseau = (e: unknown) => {
  const message = e instanceof Error ? e.message : typeof e === "object" && e && "message" in e ? String((e as { message: unknown }).message) : "";
  return /network|fetch|timeout|failed to fetch|request failed/i.test(message);
};
