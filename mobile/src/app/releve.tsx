import { useSynchro } from "@/lib/synchro";
import { useTerrain } from "@/lib/use-terrain";
import { useVente } from "@/lib/use-vente";
import { enregistrerReleve } from "@/lib/vente";
import { Bouton, Carte, Champ, Ecran, Message, Texte, Titre } from "@/ui";
import { Quantite } from "@/ui/quantite";
import { couleurs } from "@/ui/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

/** Relevé de stock (cahier, 1.4 et 5.2) : ce qui reste chez le revendeur, produit par produit. */
export default function Releve() {
  const { t, i18n } = useTranslation();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const vente = useVente();
  const params = useLocalSearchParams<{ revendeur: string; visite?: string }>();
  const [quantites, setQuantites] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  if (!terrain || !vente) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const r = terrain.portefeuille.find((x) => x.id === params.revendeur);
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));
  if (!r) return <Ecran><Bouton titre={t("commande.retour")} variante="secondaire" onPress={retour} /></Ecran>;

  const valider = async () => {
    setErreur(null);
    if (Object.keys(quantites).length === 0) return setErreur(t("releve.manque"));
    setEnCours(true);
    await enregistrerReleve({ revendeurId: r.id, visiteId: params.visite ?? null, quantites, notes });
    setEnCours(false);
    signaler();
    retour();
  };

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{t("releve.titre", { nom: r.nom })}</Titre>
      <Texte doux>{t("releve.aide")}</Texte>
      <Carte>
        {vente.catalogue.produits.map((p) => (
          <View key={p.id} style={styles.ligne}>
            <View style={styles.flex}>
              <Text style={[styles.nom, quantites[p.id] === undefined && styles.pasCompte]}>{p.traductions[i18n.language] || p.nom}</Text>
              <Texte doux petit>
                {p.unite}
              </Texte>
            </View>
            <Quantite valeur={quantites[p.id] ?? 0} onChange={(v) => setQuantites({ ...quantites, [p.id]: v })} />
          </View>
        ))}
      </Carte>
      <Champ libelle={t("commande.notes")} value={notes} onChangeText={setNotes} multiline />
      {erreur && <Message ton="erreur">{erreur}</Message>}
      <Bouton titre={t("releve.valider", { nombre: Object.keys(quantites).length })} onPress={() => void valider()} enCours={enCours} />
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  ligne: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: couleurs.bordure },
  flex: { flex: 1 },
  nom: { fontSize: 16, fontWeight: "700", color: couleurs.texte },
  pasCompte: { color: couleurs.texteDoux, fontWeight: "500" },
});
