import { prendrePhoto } from "@/lib/terrain";
import type { Remise } from "@/lib/vente";
import { Bouton, Champ, Message, Texte } from "@/ui";
import { Signature } from "@/ui/signature";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, View } from "react-native";

export const REMISE_VIDE: Remise = { nom_receptionnaire: "", signaturePng: null, photoBase64: null };

/** Pas de livraison sans preuve : signature ou photo (cahier, 3.7). */
export const remiseComplete = (r: Remise) => r.signaturePng !== null || r.photoBase64 !== null;

/** Qui reçoit, sa signature sur l'écran ou une photo. */
export function SaisieRemise({ valeur, onChange }: { valeur: Remise; onChange: (r: Remise) => void }) {
  const { t } = useTranslation();
  const [refus, setRefus] = useState(false);
  const photographier = async () => {
    const photo = await prendrePhoto().catch(() => null);
    setRefus(!photo);
    if (photo) onChange({ ...valeur, photoBase64: photo });
  };
  return (
    <View style={styles.bloc}>
      <Texte>{t("remise.titre")}</Texte>
      <Champ libelle={t("remise.receptionnaire")} value={valeur.nom_receptionnaire} onChangeText={(nom_receptionnaire) => onChange({ ...valeur, nom_receptionnaire })} autoCapitalize="words" />
      <Signature libelle={t("remise.signature")} effacer={t("remise.effacer")} onChange={(signaturePng) => onChange({ ...valeur, signaturePng })} />
      <Texte doux petit>
        {t("remise.ouPhoto")}
      </Texte>
      {valeur.photoBase64 && <Image source={{ uri: `data:image/jpeg;base64,${valeur.photoBase64}` }} style={styles.photo} />}
      <Bouton titre={valeur.photoBase64 ? t("remise.refairePhoto") : t("remise.photo")} variante="secondaire" onPress={() => void photographier()} />
      {refus && <Message ton="erreur">{t("remise.photoRefusee")}</Message>}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: 10 },
  photo: { width: "100%", height: 180, borderRadius: 12 },
});
