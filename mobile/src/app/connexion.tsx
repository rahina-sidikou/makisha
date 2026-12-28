import { useAuth, type EchecConnexion } from "@/lib/auth";
import { Bouton, Champ, Ecran, Message, Texte, Titre } from "@/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, View } from "react-native";

/** Connexion (cahier, 5.2) : téléphone et mot de passe donnés par le siège. */
export default function Connexion() {
  const { t } = useTranslation();
  const { seConnecter } = useAuth();
  const [telephone, setTelephone] = useState("");
  const [motDePasse, setMotDePasse] = useState("");
  const [echec, setEchec] = useState<EchecConnexion | null>(null);
  const [enCours, setEnCours] = useState(false);

  const valider = async () => {
    setEnCours(true);
    setEchec(null);
    const resultat = await seConnecter(telephone, motDePasse);
    setEnCours(false);
    setEchec(resultat);
  };

  return (
    <Ecran>
      <View style={styles.entete}>
        <Image source={require("../../assets/icon.png")} style={styles.logo} />
        <Titre>{t("connexion.titre")}</Titre>
        <Texte doux>{t("connexion.intro")}</Texte>
      </View>
      <Champ
        libelle={t("connexion.telephone")}
        value={telephone}
        onChangeText={setTelephone}
        placeholder={t("connexion.telephoneExemple")}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
      />
      <Champ
        libelle={t("connexion.motDePasse")}
        value={motDePasse}
        onChangeText={setMotDePasse}
        secureTextEntry
        autoCapitalize="none"
        onSubmitEditing={() => void valider()}
      />
      {echec && <Message ton="erreur">{t(`connexion.echecs.${echec}`)}</Message>}
      <Bouton
        titre={t("connexion.bouton")}
        onPress={() => void valider()}
        enCours={enCours}
        desactive={telephone.replace(/\D/g, "").length < 8 || motDePasse === ""}
      />
      <Texte doux petit>
        {t("connexion.reseau")}
      </Texte>
    </Ecran>
  );
}

const styles = StyleSheet.create({
  entete: { gap: 8, marginTop: 24, marginBottom: 8 },
  logo: { width: 64, height: 64, borderRadius: 16 },
});
