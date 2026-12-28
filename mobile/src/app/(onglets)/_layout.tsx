import { useSynchro } from "@/lib/synchro";
import { couleurs } from "@/ui/theme";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import { useTranslation } from "react-i18next";
import type { ColorValue } from "react-native";

// L'icône d'un onglet, dans la couleur que lui donne la barre (active ou non).
const icone =
  (nom: ComponentProps<typeof Ionicons>["name"]) =>
  ({ color }: { color: ColorValue }) => <Ionicons name={nom} size={26} color={typeof color === "string" ? color : couleurs.texteDoux} />;

/** Les onglets du bas : gros, avec une icône, peu de texte (cahier, 5.1). */
export default function Onglets() {
  const { t } = useTranslation();
  const { compteurs } = useSynchro();
  const aEnvoyer = compteurs.enAttente + compteurs.erreurs;
  return (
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
  );
}
