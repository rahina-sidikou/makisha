import { pageCarte, type PointCarte } from "@/ui/carte-html";
import { couleurs, tailles } from "@/ui/theme";
import { createElement } from "react";
import { StyleSheet, View } from "react-native";

/** Dans le navigateur (essais) : même carte, dans un cadre. */
export function CarteTournee({ points, ici }: { points: PointCarte[]; ici: { latitude: number; longitude: number } | null }) {
  return (
    <View style={styles.cadre}>
      {createElement("iframe", { srcDoc: pageCarte(points, ici), style: { border: 0, width: "100%", height: "100%" }, title: "carte" })}
    </View>
  );
}

const styles = StyleSheet.create({
  cadre: { height: 380, borderRadius: tailles.arrondi, overflow: "hidden", borderWidth: 1, borderColor: couleurs.bordure },
});
