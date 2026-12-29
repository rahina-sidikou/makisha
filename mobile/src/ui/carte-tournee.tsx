import { pageCarte, type PointCarte } from "@/ui/carte-html";
import { couleurs, tailles } from "@/ui/theme";
import { StyleSheet, View } from "react-native";
import { WebView } from "react-native-webview";

/** Carte de la tournée (cahier, 5.2 : arrêts en liste et sur la carte). */
export function CarteTournee({ points, ici }: { points: PointCarte[]; ici: { latitude: number; longitude: number } | null }) {
  return (
    <View style={styles.cadre}>
      <WebView originWhitelist={["*"]} source={{ html: pageCarte(points, ici) }} style={styles.carte} />
    </View>
  );
}

const styles = StyleSheet.create({
  cadre: { height: 380, borderRadius: tailles.arrondi, overflow: "hidden", borderWidth: 1, borderColor: couleurs.bordure },
  carte: { flex: 1 },
});
