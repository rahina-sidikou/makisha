import { formatDate, formatHeure } from "@/lib/format";
import { useSynchro } from "@/lib/synchro";
import { alertesDuTelephone, useVente } from "@/lib/use-vente";
import { marquerAlertesVues } from "@/lib/vente";
import { Carte, Ecran, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

const teinte = { information: couleurs.marque, attention: couleurs.attention, critique: couleurs.erreur };

/** Alertes (cahier, 5.2 et 5.3) : de ses revendeurs, tournée attribuée, encaissement rejeté. */
export default function Alertes() {
  const { t } = useTranslation();
  const { signaler } = useSynchro();
  const vente = useVente();
  const liste = vente ? alertesDuTelephone(vente) : [];
  const nouvelles = vente ? liste.filter((a) => !vente.vues.includes(a.id)).map((a) => a.id) : [];

  // Ouvertes : elles ne comptent plus comme nouvelles.
  const cle = nouvelles.join(",");
  useEffect(() => {
    if (cle) void marquerAlertesVues(cle.split(",")).then(signaler);
  }, [cle, signaler]);

  if (!vente) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));
  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{t("alertes.titre")}</Titre>
      {liste.length === 0 ? (
        <Texte doux>{t("alertes.aucune")}</Texte>
      ) : (
        liste.map((a) => (
          <Carte key={a.id}>
            <View style={styles.entete}>
              <View style={[styles.point, { backgroundColor: teinte[a.gravite] }]} />
              <Text style={styles.titre}>
                {a.cle === "tournee" ? t("alertes.tournee", { date: formatDate(a.valeurs?.jour ?? a.date) }) : a.cle === "rejet" ? t("alertes.rejet", a.valeurs) : a.titre}
              </Text>
              {nouvelles.includes(a.id) && <Text style={styles.nouvelle}>{t("alertes.nouvelle")}</Text>}
            </View>
            {a.message && <Texte doux>{a.cle === "rejet" ? t("alertes.motif", { motif: a.message }) : a.message}</Texte>}
            <Texte doux petit>
              {formatDate(a.date)} {a.cle === "tournee" ? "" : formatHeure(a.date)}
            </Texte>
          </Carte>
        ))
      )}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  entete: { flexDirection: "row", alignItems: "center", gap: 8 },
  point: { width: 12, height: 12, borderRadius: 6 },
  titre: { flex: 1, fontSize: 17, fontWeight: "700", color: couleurs.texte },
  nouvelle: { fontSize: 12, fontWeight: "800", color: couleurs.marque, backgroundColor: couleurs.marqueClair, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8, overflow: "hidden" },
});
