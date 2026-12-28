import { useTerrain } from "@/lib/use-terrain";
import { Carte, Champ, Ecran, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

const sansAccents = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Visite hors tournée : chercher un revendeur de son portefeuille. */
export default function ChoisirRevendeur() {
  const { t } = useTranslation();
  const terrain = useTerrain();
  const [recherche, setRecherche] = useState("");
  if (!terrain) return <ActivityIndicator style={{ marginTop: 80 }} />;

  const cle = sansAccents(recherche.trim());
  const chiffres = recherche.replace(/\D/g, "");
  const liste = terrain.portefeuille.filter(
    (r) => !cle || sansAccents(`${r.nom} ${r.code ?? ""}`).includes(cle) || (chiffres.length >= 3 && r.telephone.replace(/\D/g, "").includes(chiffres)),
  );

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={() => router.back()}>
        <Text style={styles.retour}>‹ {t("choisir.retour")}</Text>
      </Pressable>
      <Titre>{t("choisir.titre")}</Titre>
      <Champ libelle={t("choisir.recherche")} value={recherche} onChangeText={setRecherche} autoFocus />
      {liste.length === 0 ? (
        <Texte doux>{t("choisir.aucun")}</Texte>
      ) : (
        liste.map((r) => (
          <Pressable key={r.id} accessibilityRole="button" onPress={() => router.replace({ pathname: "/visite", params: { revendeur: r.id } })}>
            <Carte>
              <Text style={styles.nom}>{r.nom}</Text>
              <Texte doux petit>
                {[r.code, r.zone_nom, r.adresse].filter(Boolean).join(" · ")}
              </Texte>
            </Carte>
          </Pressable>
        ))
      )}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  nom: { fontSize: 18, fontWeight: "700", color: couleurs.texte },
});
