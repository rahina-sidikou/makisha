import { prendrePhoto } from "@/lib/terrain";
import type { ModePaiement, PaiementSaisi } from "@/lib/vente";
import { Bouton, Champ, Choix, Message, Texte } from "@/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Image, StyleSheet, View } from "react-native";

export type PaiementEnSaisie = Omit<PaiementSaisi, "mode"> & { mode: ModePaiement | null };
export const PAIEMENT_VIDE: PaiementEnSaisie = { mode: null, reference: "", telephone_payeur: "", recuBase64: null };

/** Mobile Money ou transfert : référence et photo du reçu obligatoires (cahier, 3.9). */
export const paiementComplet = (p: PaiementEnSaisie): p is PaiementSaisi =>
  p.mode !== null && (!p.mode.reference_obligatoire || (p.reference.trim() !== "" && p.recuBase64 !== null));

/** Mode, référence de transaction et photo du reçu. */
export function SaisiePaiement({ modes, valeur, onChange }: { modes: ModePaiement[]; valeur: PaiementEnSaisie; onChange: (p: PaiementEnSaisie) => void }) {
  const { t } = useTranslation();
  const [refus, setRefus] = useState(false);
  const photographier = async () => {
    const photo = await prendrePhoto().catch(() => null);
    setRefus(!photo);
    if (photo) onChange({ ...valeur, recuBase64: photo });
  };
  return (
    <View style={styles.bloc}>
      <Texte>{t("paiement.mode")}</Texte>
      <Choix
        options={modes.map((m) => ({ valeur: m.code, libelle: m.libelle }))}
        valeur={valeur.mode?.code ?? null}
        onChange={(code) => onChange({ ...valeur, mode: modes.find((m) => m.code === code) ?? null })}
        deuxColonnes
      />
      {valeur.mode?.reference_obligatoire && (
        <>
          <Champ libelle={t("paiement.reference")} value={valeur.reference} onChangeText={(reference) => onChange({ ...valeur, reference })} autoCapitalize="characters" />
          <Champ
            libelle={t("paiement.telephonePayeur")}
            value={valeur.telephone_payeur}
            onChangeText={(telephone_payeur) => onChange({ ...valeur, telephone_payeur })}
            keyboardType="phone-pad"
          />
          {valeur.recuBase64 && <Image source={{ uri: `data:image/jpeg;base64,${valeur.recuBase64}` }} style={styles.photo} />}
          <Bouton titre={valeur.recuBase64 ? t("paiement.refaireRecu") : t("paiement.photoRecu")} variante="secondaire" onPress={() => void photographier()} />
          {refus && <Message ton="erreur">{t("paiement.photoRefusee")}</Message>}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bloc: { gap: 10 },
  photo: { width: "100%", height: 180, borderRadius: 12 },
});
