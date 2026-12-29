import "@/i18n";
import { AuthProvider, useAuth } from "@/lib/auth";
import { ouvrirBase } from "@/lib/base-locale";
import { SynchroProvider } from "@/lib/synchro";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

void SplashScreen.preventAutoHideAsync();

/** Chaque écran n'est ouvert qu'à qui doit le voir : connexion, mot de passe provisoire, application. */
function Navigation() {
  const { etat, profil } = useAuth();
  const provisoire = Boolean(profil?.mot_de_passe_provisoire);

  useEffect(() => {
    if (etat !== "chargement") void SplashScreen.hideAsync();
  }, [etat]);

  if (etat === "chargement") return null;
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={etat === "connecte" && !provisoire}>
        <Stack.Screen name="(onglets)" />
        <Stack.Screen name="visite" />
        <Stack.Screen name="choisir-revendeur" />
        <Stack.Screen name="revendeur" />
        <Stack.Screen name="nouveau-revendeur" />
        <Stack.Screen name="commande" />
        <Stack.Screen name="encaissement" />
        <Stack.Screen name="livraisons" />
        <Stack.Screen name="livraison" />
        <Stack.Screen name="releve" />
        <Stack.Screen name="stock" />
        <Stack.Screen name="alertes" />
        <Stack.Screen name="documents" />
      </Stack.Protected>
      <Stack.Protected guard={etat === "connecte"}>
        <Stack.Screen name="mot-de-passe" />
      </Stack.Protected>
      <Stack.Protected guard={etat === "verrouille"}>
        <Stack.Screen name="verrou" />
      </Stack.Protected>
      <Stack.Protected guard={etat === "deconnecte"}>
        <Stack.Screen name="connexion" />
      </Stack.Protected>
    </Stack>
  );
}

export default function Racine() {
  // Rien ne s'affiche avant que la base du téléphone soit ouverte.
  const [pret, setPret] = useState(false);
  useEffect(() => {
    void ouvrirBase().then(() => setPret(true));
  }, []);
  if (!pret) return null;
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <SynchroProvider>
          <StatusBar style="dark" />
          <Navigation />
        </SynchroProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
