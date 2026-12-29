import { couleurs, tailles } from "@/ui/theme";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

/** Quantité avec de gros boutons − et + (cahier, 5.2 : une vente en quelques touches). */
export function Quantite({ valeur, onChange, max }: { valeur: number; onChange: (v: number) => void; max?: number }) {
  const borne = (v: number) => Math.max(0, max !== undefined ? Math.min(v, max) : v);
  return (
    <View style={styles.ligne}>
      <Pressable accessibilityRole="button" accessibilityLabel="−" onPress={() => onChange(borne(valeur - 1))} style={[styles.bouton, valeur <= 0 && styles.inactif]}>
        <Text style={styles.signe}>−</Text>
      </Pressable>
      <TextInput
        value={String(valeur)}
        onChangeText={(v) => onChange(borne(Number(v.replace(/\D/g, "")) || 0))}
        keyboardType="number-pad"
        style={styles.saisie}
        selectTextOnFocus
      />
      <Pressable accessibilityRole="button" accessibilityLabel="+" onPress={() => onChange(borne(valeur + 1))} style={[styles.bouton, max !== undefined && valeur >= max && styles.inactif]}>
        <Text style={styles.signe}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  ligne: { flexDirection: "row", alignItems: "center", gap: 6 },
  bouton: { width: 44, height: 44, borderRadius: 22, backgroundColor: couleurs.marque, alignItems: "center", justifyContent: "center" },
  inactif: { opacity: 0.35 },
  signe: { color: "#fff", fontSize: 24, fontWeight: "700", lineHeight: 26 },
  saisie: { width: 56, height: 44, textAlign: "center", fontSize: tailles.texte, fontWeight: "700", color: couleurs.texte, borderWidth: 1, borderColor: couleurs.bordure, borderRadius: 10, backgroundColor: "#fff" },
});
