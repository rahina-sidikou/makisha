import { formatDistance } from "@/lib/format";
import { distanceM, positionActuelle, type Position } from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { Bouton, Carte, Champ, Choix, Ecran, Message, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

const sansAccents = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Revendeurs (cahier, 5.2) : son portefeuille, recherche, les plus proches. */
export default function Revendeurs() {
  const { t } = useTranslation();
  const terrain = useTerrain();
  const [recherche, setRecherche] = useState("");
  const [ordre, setOrdre] = useState<"nom" | "proches">("nom");
  const [ici, setIci] = useState<Position | null>(null);
  const [sansPosition, setSansPosition] = useState(false);

  if (!terrain) return <ActivityIndicator style={{ marginTop: 80 }} />;

  const choisirOrdre = async (o: "nom" | "proches") => {
    setOrdre(o);
    if (o === "proches" && !ici) {
      const p = await positionActuelle();
      setIci(p);
      setSansPosition(!p);
    }
  };

  const cle = sansAccents(recherche.trim());
  const chiffres = recherche.replace(/\D/g, "");
  const liste = terrain.portefeuille
    .filter((r) => !cle || sansAccents(`${r.nom} ${r.code ?? ""}`).includes(cle) || (chiffres.length >= 3 && r.telephone.replace(/\D/g, "").includes(chiffres)))
    .map((r) => ({ ...r, distance: ici && r.latitude !== null && r.longitude !== null ? distanceM(ici, { latitude: r.latitude, longitude: r.longitude }) : null }));
  if (ordre === "proches" && ici) liste.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));

  return (
    <Ecran>
      <Titre>{t("revendeurs.titre")}</Titre>
      <Bouton titre={t("revendeurs.nouveau")} onPress={() => router.push("/nouveau-revendeur")} />
      <Champ libelle={t("revendeurs.recherche")} value={recherche} onChangeText={setRecherche} />
      <Choix
        options={[
          { valeur: "nom" as const, libelle: t("revendeurs.tous") },
          { valeur: "proches" as const, libelle: t("revendeurs.proches") },
        ]}
        valeur={ordre}
        onChange={(o) => void choisirOrdre(o)}
        deuxColonnes
      />
      {ordre === "proches" && sansPosition && <Message ton="attention">{t("revendeurs.positionIndisponible")}</Message>}
      <Texte doux petit>
        {t("revendeurs.nombre", { nombre: liste.length })}
      </Texte>

      {liste.length === 0 ? (
        <Texte doux>{t("revendeurs.aucun")}</Texte>
      ) : (
        liste.map((r) => (
          <Pressable key={r.id} accessibilityRole="button" onPress={() => router.push({ pathname: "/revendeur", params: { id: r.id } })}>
            <Carte>
              <View style={styles.ligne}>
                <Text style={styles.nom}>{r.nom}</Text>
                {r.distance !== null && <Text style={styles.distance}>{formatDistance(r.distance)}</Text>}
              </View>
              <Texte doux petit>
                {[r.code, r.zone_nom].filter(Boolean).join(" · ") || "—"}
              </Texte>
              <View style={styles.etiquettes}>
                {r.en_retard > 0 && <Text style={[styles.etiquette, styles.retard]}>{t("revendeurs.retard")}</Text>}
                {r.statut === "suspendu" && <Text style={[styles.etiquette, styles.suspendu]}>{t("revendeurs.suspendu")}</Text>}
                {r.local && <Text style={[styles.etiquette, styles.local]}>{t("revendeurs.enAttente")}</Text>}
              </View>
            </Carte>
          </Pressable>
        ))
      )}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  ligne: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  nom: { fontSize: 18, fontWeight: "700", color: couleurs.texte, flexShrink: 1 },
  distance: { fontSize: 15, fontWeight: "600", color: couleurs.marque },
  etiquettes: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  etiquette: { fontSize: 13, fontWeight: "700", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: "hidden" },
  retard: { color: couleurs.erreur, backgroundColor: couleurs.erreurClair },
  suspendu: { color: couleurs.texte, backgroundColor: couleurs.bordure },
  local: { color: couleurs.attention, backgroundColor: couleurs.attentionClair },
});
