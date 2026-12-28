import { LANGUES, type Langue } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { ajouterEnvoi, ecrireCache } from "@/lib/base-locale";
import { useSynchro } from "@/lib/synchro";
import { Bouton, Carte, Ecran, Ligne, Message, Texte, Titre } from "@/ui";
import { couleurs, tailles } from "@/ui/theme";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

/** Profil (cahier, 5.2) : langue, mot de passe, version, déconnexion. */
export default function Profil() {
  const { t, i18n } = useTranslation();
  const { profil, appliquerLangue, seDeconnecter } = useAuth();
  const { compteurs, signaler } = useSynchro();
  const aEnvoyer = compteurs.enAttente + compteurs.erreurs;
  const [confirmer, setConfirmer] = useState(false);

  // La langue change tout de suite ; le siège l'apprend au prochain envoi.
  const choisirLangue = async (langue: Langue) => {
    if (!profil || langue === i18n.language) return;
    appliquerLangue(langue);
    await ecrireCache("langue", langue);
    await ajouterEnvoi("profil.langue", { id: profil.id, langue });
    signaler();
  };


  return (
    <Ecran>
      <Titre>{t("profil.titre")}</Titre>
      <Carte>
        <Text style={styles.nom}>{profil?.nom_complet}</Text>
        <Ligne libelle={t("profil.code")} valeur={profil?.code_agent ?? "—"} />
        <Ligne libelle={t("profil.telephone")} valeur={profil?.telephone ?? "—"} />
        <Ligne libelle={t("profil.zone")} valeur={profil?.zone_nom ?? "—"} />
      </Carte>

      <Texte>{t("profil.langue")}</Texte>
      <View style={styles.langues}>
        {LANGUES.map((l) => (
          <Pressable
            key={l}
            accessibilityRole="radio"
            accessibilityState={{ checked: i18n.language === l }}
            onPress={() => void choisirLangue(l)}
            style={[styles.langue, i18n.language === l && styles.langueChoisie]}
          >
            <Text style={[styles.langueTexte, i18n.language === l && styles.langueTexteChoisi]}>{t(`profil.langues.${l}`)}</Text>
          </Pressable>
        ))}
      </View>
      {i18n.language !== "fr" && (
        <Texte doux petit>
          {t("profil.traduction")}
        </Texte>
      )}

      <Bouton titre={t("profil.motDePasse")} variante="secondaire" onPress={() => router.push("/mot-de-passe")} />
      {aEnvoyer > 0 && <Message ton="attention">{t("profil.deconnexionBloquee", { nombre: aEnvoyer })}</Message>}
      {confirmer ? (
        <Carte>
          <Texte>{t("profil.confirmerTitre")}</Texte>
          <Texte doux petit>
            {t("profil.confirmerTexte")}
          </Texte>
          <Bouton titre={t("profil.oui")} variante="danger" onPress={() => void seDeconnecter()} />
          <Bouton titre={t("profil.annuler")} variante="secondaire" onPress={() => setConfirmer(false)} />
        </Carte>
      ) : (
        <Bouton titre={t("profil.deconnexion")} variante="danger" onPress={() => setConfirmer(true)} desactive={aEnvoyer > 0} />
      )}
      <Texte doux petit>
        {t("profil.version", { version: Constants.expoConfig?.version ?? "" })}
      </Texte>
    </Ecran>
  );
}

const styles = StyleSheet.create({
  nom: { fontSize: 20, fontWeight: "700", color: couleurs.texte },
  langues: { flexDirection: "row", gap: 8 },
  langue: {
    flex: 1,
    minHeight: tailles.bouton,
    borderRadius: tailles.arrondi,
    borderWidth: 1.5,
    borderColor: couleurs.bordure,
    backgroundColor: couleurs.carte,
    alignItems: "center",
    justifyContent: "center",
  },
  langueChoisie: { borderColor: couleurs.marque, backgroundColor: couleurs.marqueClair },
  langueTexte: { fontSize: 16, fontWeight: "600", color: couleurs.texte },
  langueTexteChoisi: { color: couleurs.marque },
});
