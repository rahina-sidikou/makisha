import { formatDate, formatMontant } from "@/lib/format";
import { useVente } from "@/lib/use-vente";
import { Carte, Ecran, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

/** Livraisons à faire (cahier, 5.2) : les commandes que le siège lui a confiées. */
export default function Livraisons() {
  const { t } = useTranslation();
  const vente = useVente();
  if (!vente) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{t("livraison.liste")}</Titre>
      {vente.livraisons.length === 0 ? (
        <Texte doux>{t("livraison.aucune")}</Texte>
      ) : (
        vente.livraisons.map((l) => (
          <Pressable key={l.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/livraison", params: { id: l.id } })}>
            <Carte>
              <Text style={styles.nom}>{l.revendeur_nom}</Text>
              <Texte doux petit>
                {[l.commande_numero, formatMontant(l.commande_montant), l.date_prevue ? formatDate(l.date_prevue) : null, l.zone_nom].filter(Boolean).join(" · ")}
              </Texte>
              <Texte doux petit>
                {t("livraison.produits", { nombre: l.lignes.length })}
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
