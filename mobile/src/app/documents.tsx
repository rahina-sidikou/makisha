import { bonDeCommande, devis, facture, partagerPdf, recu } from "@/lib/documents";
import { formatDate, formatMontant } from "@/lib/format";
import { useVente } from "@/lib/use-vente";
import { Bouton, Carte, Champ, Choix, Ecran, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

const sansAccents = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Documents (cahier, 5.2 et 6.2) : devis, bon de livraison, facture, reçu en PDF, même hors ligne. */
export default function Documents() {
  const { t } = useTranslation();
  const vente = useVente();
  const [quoi, setQuoi] = useState<"commandes" | "recus">("commandes");
  const [recherche, setRecherche] = useState("");
  if (!vente) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));
  const cle = sansAccents(recherche.trim());
  const trouve = (v: string) => !cle || sansAccents(v).includes(cle);
  const e = vente.entreprise;

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{t("documents.titre")}</Titre>
      <Choix
        options={[
          { valeur: "commandes" as const, libelle: t("documents.commandes") },
          { valeur: "recus" as const, libelle: t("documents.recus") },
        ]}
        valeur={quoi}
        onChange={setQuoi}
        deuxColonnes
      />
      <Champ libelle={t("documents.recherche")} value={recherche} onChangeText={setRecherche} />

      {quoi === "commandes"
        ? vente.commandes
            .filter((c) => trouve(`${c.numero} ${c.revendeur_nom}`))
            .slice(0, 40)
            .map((c) => (
              <Carte key={c.id}>
                <View style={styles.ligne}>
                  <Text style={styles.nom}>{c.numero}</Text>
                  <Text style={styles.nom}>{formatMontant(c.montant_total)}</Text>
                </View>
                <Texte doux petit>
                  {[c.revendeur_nom, formatDate(c.date_commande), t(`fiche.statutsCommande.${c.statut}`, { defaultValue: c.statut }), c.local ? t("revendeurs.enAttente") : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Texte>
                <View style={styles.boutons}>
                  <View style={styles.flex}>
                    <Bouton
                      titre={c.statut === "devis" ? t("documents.devis") : t("documents.facture")}
                      variante="secondaire"
                      onPress={() => void partagerPdf(c.statut === "devis" ? devis(e, c) : facture(e, c), c.numero)}
                    />
                  </View>
                  {c.statut !== "devis" && c.statut !== "annulee" && (
                    <View style={styles.flex}>
                      <Bouton titre={t("documents.bon")} variante="secondaire" onPress={() => void partagerPdf(bonDeCommande(e, c), c.numero)} />
                    </View>
                  )}
                </View>
              </Carte>
            ))
        : vente.encaissements
            .filter((p) => trouve(`${p.numero} ${p.revendeur_nom}`))
            .slice(0, 40)
            .map((p) => (
              <Carte key={p.id}>
                <View style={styles.ligne}>
                  <Text style={styles.nom}>{p.numero}</Text>
                  <Text style={styles.nom}>{formatMontant(p.montant)}</Text>
                </View>
                <Texte doux petit>
                  {[p.revendeur_nom, formatDate(p.encaisse_le), p.mode_libelle, t(`documents.statuts.${p.statut}`)].join(" · ")}
                </Texte>
                <Bouton titre={t("documents.recu")} variante="secondaire" onPress={() => void partagerPdf(recu(e, p), p.numero)} />
              </Carte>
            ))}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  ligne: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  nom: { fontSize: 17, fontWeight: "700", color: couleurs.texte },
  boutons: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
});
