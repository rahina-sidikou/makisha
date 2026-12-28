import { derniersEnvois, reessayerEnvoi, type Envoi } from "@/lib/base-locale";
import { useSynchro } from "@/lib/synchro";
import { Bouton, Carte, Ecran, Ligne, Message, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

const couleurStatut = { en_attente: couleurs.attention, envoye: couleurs.succes, erreur: couleurs.erreur };

const heure = (iso: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Synchronisation (cahier, 3.12 et 5.2) : réseau, en attente, erreurs expliquées, bouton. */
export default function Synchronisation() {
  const { t } = useTranslation();
  const { enLigne, enCours, compteurs, derniere, synchroniser, signaler, version } = useSynchro();
  const [envois, setEnvois] = useState<Envoi[]>([]);
  // La liste est relue après chaque envoi ou ajout.
  useEffect(() => {
    void derniersEnvois(30).then(setEnvois);
  }, [version]);

  return (
    <Ecran>
      <Titre>{t("synchro.titre")}</Titre>
      <Message ton={enLigne ? "succes" : "attention"}>{t(enLigne ? "synchro.enLigne" : "synchro.horsLigne")}</Message>
      <Carte>
        <Ligne libelle={t("synchro.enAttente")} valeur={compteurs.enAttente} />
        <Ligne libelle={t("synchro.erreurs")} valeur={compteurs.erreurs} />
        <Ligne libelle={t("synchro.envoyes")} valeur={compteurs.envoyes} />
        <Texte doux petit>
          {derniere ? t("synchro.derniere", { quand: heure(derniere) }) : t("synchro.jamais")}
        </Texte>
      </Carte>
      <Bouton titre={enCours ? t("synchro.enCours") : t("synchro.bouton")} onPress={() => void synchroniser()} enCours={enCours} desactive={!enLigne} />
      <Texte doux petit>
        {t("synchro.auto")}
      </Texte>

      <Texte>{t("synchro.liste")}</Texte>
      {envois.length === 0 ? (
        <Texte doux>{t("synchro.aucun")}</Texte>
      ) : (
        envois.map((e: Envoi) => (
          <Carte key={e.id}>
            <View style={styles.entete}>
              <Text style={styles.type}>{t(`synchro.types.${e.type}`, { defaultValue: e.type })}</Text>
              <Text style={[styles.statut, { color: couleurStatut[e.statut] }]}>{t(`synchro.statuts.${e.statut}`)}</Text>
            </View>
            <Texte doux petit>
              {heure(e.cree_le)}
            </Texte>
            {e.statut === "erreur" && (
              <>
                <Message ton="erreur">{e.erreur ?? ""}</Message>
                <Texte doux petit>
                  {t("synchro.erreurAide")}
                </Texte>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void reessayerEnvoi(e.id).then(signaler)}
                >
                  <Text style={styles.lien}>{t("synchro.reessayer")}</Text>
                </Pressable>
              </>
            )}
          </Carte>
        ))
      )}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  entete: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  type: { fontSize: 17, fontWeight: "600", color: couleurs.texte, flexShrink: 1 },
  statut: { fontSize: 15, fontWeight: "700" },
  lien: { fontSize: 17, fontWeight: "700", color: couleurs.marque, paddingVertical: 6 },
});
