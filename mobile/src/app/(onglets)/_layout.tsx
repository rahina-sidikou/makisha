import { useAuth } from "@/lib/auth";
import { useSynchro } from "@/lib/synchro";
import { lireReglages, noterPosition, positionActuelle } from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { couleurs } from "@/ui/theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import { useEffect, type ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import type { ColorValue } from "react-native";

// L'icône d'un onglet, dans la couleur que lui donne la barre (active ou non).
const icone =
  (nom: ComponentProps<typeof Ionicons>["name"]) =>
  ({ color }: { color: ColorValue }) => <Ionicons name={nom} size={26} color={typeof color === "string" ? color : couleurs.texteDoux} />;

/**
 * Pendant la journée, une position toutes les N minutes (réglage du siège),
 * tant que l'application est ouverte ; rien avant le début ni après la fin.
 */
function SuiviPosition() {
  const { profil } = useAuth();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const active = Boolean(terrain?.journee && !terrain.journee.fin_le);
  const agentId = profil?.id ?? null;
  useEffect(() => {
    if (!active || !agentId) return;
    let minuterie: ReturnType<typeof setInterval> | null = null;
    void lireReglages().then(({ intervalleMinutes }) => {
      minuterie = setInterval(() => {
        void positionActuelle()
          .then((p) => noterPosition(agentId, "intervalle", p))
          .then(signaler);
      }, Math.max(1, intervalleMinutes) * 60_000);
    });
    return () => {
      if (minuterie) clearInterval(minuterie);
    };
  }, [active, agentId, signaler]);
  return null;
}

/** Les onglets du bas : gros, avec une icône, peu de texte (cahier, 5.1). */
export default function Onglets() {
  const { t } = useTranslation();
  const { compteurs } = useSynchro();
  const aEnvoyer = compteurs.enAttente + compteurs.erreurs;
  return (
    <>
      <SuiviPosition />
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: couleurs.marque,
          tabBarInactiveTintColor: couleurs.texteDoux,
          tabBarLabelStyle: { fontSize: 13, fontWeight: "600" },
          tabBarStyle: { height: 64, paddingTop: 6 },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: t("onglets.journee"), tabBarIcon: icone("sunny-outline") }}
        />
        <Tabs.Screen
          name="tournee"
          options={{ title: t("onglets.tournee"), tabBarIcon: icone("map-outline") }}
        />
        <Tabs.Screen
          name="revendeurs"
          options={{ title: t("onglets.revendeurs"), tabBarIcon: icone("people-outline") }}
        />
        <Tabs.Screen
          name="synchronisation"
          options={{
            title: t("onglets.synchro"),
            tabBarIcon: icone("cloud-upload-outline"),
            tabBarBadge: aEnvoyer > 0 ? aEnvoyer : undefined,
            tabBarBadgeStyle: { backgroundColor: compteurs.erreurs > 0 ? couleurs.erreur : couleurs.attention },
          }}
        />
        <Tabs.Screen
          name="profil"
          options={{ title: t("onglets.profil"), tabBarIcon: icone("person-circle-outline") }}
        />
      </Tabs>
    </>
  );
}
