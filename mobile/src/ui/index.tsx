import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { couleurs, tailles } from "./theme";

/**
 * Les briques des écrans : gros boutons, gros textes, peu de choses par
 * écran (cahier, 5.1 : « simple, une vente en quelques touches »).
 */

export function Ecran({ children, defilant = true }: { children: ReactNode; defilant?: boolean }) {
  return (
    <SafeAreaView style={styles.ecran} edges={["top", "left", "right"]}>
      {defilant ? (
        <ScrollView contentContainerStyle={styles.contenu} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={styles.contenu}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Titre({ children }: { children: ReactNode }) {
  return <Text style={styles.titre}>{children}</Text>;
}

export function Texte({ children, doux = false, petit = false }: { children: ReactNode; doux?: boolean; petit?: boolean }) {
  return <Text style={[styles.texte, doux && styles.doux, petit && styles.petit]}>{children}</Text>;
}

export function Carte({ children }: { children: ReactNode }) {
  return <View style={styles.carte}>{children}</View>;
}

type VarianteBouton = "principal" | "secondaire" | "danger";

export function Bouton({
  titre,
  onPress,
  variante = "principal",
  desactive = false,
  enCours = false,
}: {
  titre: string;
  onPress: () => void;
  variante?: VarianteBouton;
  desactive?: boolean;
  enCours?: boolean;
}) {
  const inactif = desactive || enCours;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: inactif }}
      disabled={inactif}
      onPress={onPress}
      style={({ pressed }) => [styles.bouton, styles[variante], inactif && styles.inactif, pressed && styles.appuye]}
    >
      {enCours ? (
        <ActivityIndicator color={variante === "secondaire" ? couleurs.marque : "#fff"} />
      ) : (
        <Text style={[styles.boutonTexte, variante === "secondaire" && styles.boutonTexteSecondaire]}>{titre}</Text>
      )}
    </Pressable>
  );
}

export function Champ({ libelle, ...props }: TextInputProps & { libelle: string }) {
  return (
    <View style={styles.champ}>
      <Text style={styles.libelle}>{libelle}</Text>
      <TextInput placeholderTextColor={couleurs.texteDoux} style={styles.saisie} {...props} />
    </View>
  );
}

type Ton = "erreur" | "attention" | "succes" | "info";
const tons: Record<Ton, { fond: string; texte: string }> = {
  erreur: { fond: couleurs.erreurClair, texte: couleurs.erreur },
  attention: { fond: couleurs.attentionClair, texte: couleurs.attention },
  succes: { fond: couleurs.succesClair, texte: couleurs.succes },
  info: { fond: couleurs.marqueClair, texte: couleurs.marque },
};

export function Message({ ton, children }: { ton: Ton; children: ReactNode }) {
  return (
    <View style={[styles.message, { backgroundColor: tons[ton].fond }]} accessibilityRole="alert">
      <Text style={[styles.texte, { color: tons[ton].texte }]}>{children}</Text>
    </View>
  );
}

/** Une liste de gros choix, un seul sélectionné (motifs, objets…) ; « deuxColonnes » pour les listes courtes. */
export function Choix<T extends string>({
  options,
  valeur,
  onChange,
  deuxColonnes = false,
}: {
  options: { valeur: T; libelle: string }[];
  valeur: T | null;
  onChange: (valeur: T) => void;
  deuxColonnes?: boolean;
}) {
  return (
    <View style={[styles.choix, deuxColonnes && styles.choixColonnes]}>
      {options.map((o) => (
        <Pressable
          key={o.valeur}
          accessibilityRole="radio"
          accessibilityState={{ checked: valeur === o.valeur }}
          onPress={() => onChange(o.valeur)}
          style={[styles.option, deuxColonnes && styles.optionColonne, valeur === o.valeur && styles.optionChoisie]}
        >
          <Text style={[styles.texte, valeur === o.valeur && styles.optionTexteChoisi]}>{o.libelle}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Une ligne « libellé ……… valeur ». */
export function Ligne({ libelle, valeur }: { libelle: string; valeur: ReactNode }) {
  return (
    <View style={styles.ligne}>
      <Text style={[styles.texte, styles.doux]}>{libelle}</Text>
      <Text style={[styles.texte, styles.valeur]}>{valeur}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  ecran: { flex: 1, backgroundColor: couleurs.fond },
  contenu: { padding: tailles.marge, gap: 14, flexGrow: 1 },
  titre: { fontSize: tailles.titre, fontWeight: "700", color: couleurs.texte },
  texte: { fontSize: tailles.texte, color: couleurs.texte, lineHeight: 24 },
  doux: { color: couleurs.texteDoux },
  petit: { fontSize: tailles.petit, lineHeight: 20 },
  carte: {
    backgroundColor: couleurs.carte,
    borderRadius: tailles.arrondi,
    borderWidth: 1,
    borderColor: couleurs.bordure,
    padding: tailles.marge,
    gap: 10,
  },
  bouton: {
    minHeight: tailles.bouton,
    borderRadius: tailles.arrondi,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
  },
  principal: { backgroundColor: couleurs.marque },
  secondaire: { backgroundColor: couleurs.carte, borderWidth: 1.5, borderColor: couleurs.marque },
  danger: { backgroundColor: couleurs.erreur },
  inactif: { opacity: 0.45 },
  appuye: { opacity: 0.8 },
  boutonTexte: { color: "#fff", fontSize: 18, fontWeight: "700" },
  boutonTexteSecondaire: { color: couleurs.marque },
  champ: { gap: 6 },
  libelle: { fontSize: tailles.petit, fontWeight: "600", color: couleurs.texte },
  saisie: {
    minHeight: tailles.bouton,
    borderRadius: tailles.arrondi,
    borderWidth: 1,
    borderColor: couleurs.bordure,
    backgroundColor: couleurs.carte,
    paddingHorizontal: 14,
    fontSize: 18,
    color: couleurs.texte,
  },
  message: { borderRadius: tailles.arrondi, padding: 14 },
  ligne: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  choix: { gap: 8 },
  choixColonnes: { flexDirection: "row", flexWrap: "wrap" },
  optionColonne: { flexBasis: "47%", flexGrow: 1 },
  option: {
    minHeight: 52,
    borderRadius: tailles.arrondi,
    borderWidth: 1.5,
    borderColor: couleurs.bordure,
    backgroundColor: couleurs.carte,
    paddingHorizontal: 14,
    justifyContent: "center",
  },
  optionChoisie: { borderColor: couleurs.marque, backgroundColor: couleurs.marqueClair },
  optionTexteChoisi: { color: couleurs.marque, fontWeight: "700" },
  valeur: { fontWeight: "600", flexShrink: 1, textAlign: "right" },
});
