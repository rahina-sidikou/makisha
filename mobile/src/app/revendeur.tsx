import { formatDate, formatHeure, formatMontant, formatTelephone } from "@/lib/format";
import { useTerrain } from "@/lib/use-terrain";
import { Bouton, Carte, Ecran, Ligne, Message, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";

const international = (telephone: string) => {
  const d = telephone.replace(/\D/g, "");
  return d.length === 8 ? `227${d}` : d;
};

/** Fiche revendeur (cahier, 5.2) : coordonnées, appel et WhatsApp, crédit, impayés, historique. */
export default function FicheRevendeur() {
  const { t } = useTranslation();
  const { id } = useLocalSearchParams<{ id: string }>();
  const terrain = useTerrain();
  if (!terrain) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const r = terrain.portefeuille.find((x) => x.id === id);
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/revendeurs"));
  if (!r) {
    return (
      <Ecran>
        <Bouton titre={t("fiche.retour")} variante="secondaire" onPress={retour} />
      </Ecran>
    );
  }
  const commandes = terrain.historique.commandes.filter((c) => c.revendeur_id === r.id).slice(0, 5);
  const visites = terrain.historique.visites.filter((v) => v.revendeur_id === r.id).slice(0, 5);
  const journeeOuverte = Boolean(terrain.journee && !terrain.journee.fin_le);

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("fiche.retour")}</Text>
      </Pressable>
      <Titre>{r.nom}</Titre>
      <Texte doux>{[r.code, t(`nouveauRevendeur.types.${r.type_pdv}`), t(`fiche.niveaux.${r.niveau}`)].filter(Boolean).join(" · ")}</Texte>
      {r.local && <Message ton="attention">{t("fiche.local")}</Message>}
      {r.statut === "suspendu" && <Message ton="erreur">{t("fiche.suspendu")}</Message>}

      <View style={styles.contacts}>
        <View style={styles.contact}>
          <Bouton titre={t("visite.appeler")} variante="secondaire" onPress={() => void Linking.openURL(`tel:+${international(r.telephone)}`)} />
        </View>
        <View style={styles.contact}>
          <Bouton titre={t("visite.whatsapp")} variante="secondaire" onPress={() => void Linking.openURL(`https://wa.me/${international(r.telephone)}`)} />
        </View>
      </View>

      <Carte>
        <Ligne libelle={t("fiche.gerant")} valeur={r.nom_gerant ?? "—"} />
        <Ligne libelle={t("fiche.telephone")} valeur={formatTelephone(r.telephone)} />
        <Ligne libelle={t("fiche.zone")} valeur={r.zone_nom ?? "—"} />
        <Ligne libelle={t("fiche.adresse")} valeur={r.adresse ?? "—"} />
      </Carte>

      <Carte>
        <Texte>{t("fiche.credit")}</Texte>
        <Ligne libelle={t("fiche.plafond")} valeur={r.plafond_credit > 0 ? formatMontant(r.plafond_credit) : t("fiche.comptant")} />
        <Ligne libelle={t("fiche.doit")} valeur={formatMontant(r.encours)} />
        <Ligne libelle={t("fiche.enRetard")} valeur={<Text style={r.en_retard > 0 ? styles.alerte : undefined}>{formatMontant(r.en_retard)}</Text>} />
        <Ligne libelle={t("fiche.disponible")} valeur={formatMontant(r.credit_disponible)} />
      </Carte>

      {journeeOuverte && <Bouton titre={t("fiche.visiter")} onPress={() => router.push({ pathname: "/visite", params: { revendeur: r.id } })} />}
      {!r.local && r.encours > 0 && (
        <Bouton titre={t("fiche.encaisser")} variante="secondaire" onPress={() => router.push({ pathname: "/encaissement", params: { revendeur: r.id } })} />
      )}

      <Carte>
        <Texte>{t("fiche.commandes")}</Texte>
        {commandes.length === 0 ? (
          <Texte doux petit>
            {t("fiche.aucuneCommande")}
          </Texte>
        ) : (
          commandes.map((c) => (
            <View key={c.id} style={styles.ligneHistorique}>
              <View style={styles.flex}>
                <Text style={styles.libelle}>{c.numero}</Text>
                <Texte doux petit>
                  {formatDate(c.date_commande)} · {t(`fiche.statutsCommande.${c.statut}`, { defaultValue: c.statut })}
                </Texte>
              </View>
              <View style={styles.droite}>
                <Text style={styles.libelle}>{formatMontant(c.montant_total)}</Text>
                <Text style={[styles.petit, c.en_retard ? styles.alerte : styles.doux]}>
                  {c.reste_du > 0 ? t("fiche.reste", { montant: formatMontant(c.reste_du) }) : t("fiche.payee")}
                </Text>
              </View>
            </View>
          ))
        )}
      </Carte>

      <Carte>
        <Texte>{t("fiche.visites")}</Texte>
        {visites.length === 0 ? (
          <Texte doux petit>
            {t("fiche.aucuneVisite")}
          </Texte>
        ) : (
          visites.map((v) => (
            <Texte key={v.id} doux petit>
              {formatDate(v.arrivee_le)} {formatHeure(v.arrivee_le)}
              {v.motif_sans_resultat ? ` · ${t(`visite.motifs.${v.motif_sans_resultat}`)}` : ""}
              {!v.passage_confirme ? ` · ${t("fiche.nonConfirmee")}` : ""}
            </Texte>
          ))
        )}
      </Carte>
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  contacts: { flexDirection: "row", gap: 8 },
  contact: { flex: 1 },
  alerte: { color: couleurs.erreur, fontWeight: "700" },
  ligneHistorique: { flexDirection: "row", gap: 10, paddingVertical: 4 },
  flex: { flex: 1 },
  droite: { alignItems: "flex-end" },
  libelle: { fontSize: 16, fontWeight: "600", color: couleurs.texte },
  petit: { fontSize: 14 },
  doux: { color: couleurs.texteDoux },
});
