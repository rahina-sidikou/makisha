import { useSynchro } from "@/lib/synchro";
import { MOTIFS, positionActuelle, sauterArret, type Arret, type MotifSansResultat, type Position } from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { Bouton, Carte, Champ, Choix, Ecran, Message, Texte, Titre } from "@/ui";
import { CarteTournee } from "@/ui/carte-tournee";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

const couleurStatut = { prevu: couleurs.marque, fait: couleurs.succes, saute: couleurs.attention };

/** Ma tournée (cahier, 5.2) : les arrêts du jour dans l'ordre ; ouvrir la visite ou sauter avec motif. */
export default function Tournee() {
  const { t } = useTranslation();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const [aSauter, setASauter] = useState<Arret | null>(null);
  const [motif, setMotif] = useState<MotifSansResultat | null>(null);
  const [note, setNote] = useState("");
  const [vue, setVue] = useState<"liste" | "carte">("liste");
  const [ici, setIci] = useState<Position | null>(null);

  if (!terrain) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const { journee, tournee } = terrain;
  const ouverte = Boolean(journee && !journee.fin_le);
  const arrets = tournee?.arrets ?? [];

  const ouvrir = (a: Arret) =>
    router.push({ pathname: "/visite", params: { revendeur: a.revendeur_id, arret: a.id, objet: a.objet } });

  const sauter = async () => {
    if (!aSauter || !motif) return;
    await sauterArret(aSauter.id, motif, note);
    setASauter(null);
    setMotif(null);
    setNote("");
    signaler();
  };

  return (
    <Ecran>
      <Titre>{tournee?.nom ?? t("tournee.titre")}</Titre>
      {!journee && <Message ton="attention">{t("tournee.demarrerAvant")}</Message>}
      {journee?.fin_le && <Message ton="info">{t("tournee.journeeTerminee")}</Message>}
      {!tournee ? (
        <Texte doux>{t("tournee.aucune")}</Texte>
      ) : (
        <Texte doux>{t("tournee.progression", { faits: arrets.filter((a) => a.statut !== "prevu").length, total: arrets.length })}</Texte>
      )}

      {arrets.length > 0 && (
        <Choix
          options={[
            { valeur: "liste" as const, libelle: t("tournee.liste") },
            { valeur: "carte" as const, libelle: t("tournee.carte") },
          ]}
          valeur={vue}
          onChange={(v) => {
            setVue(v);
            if (v === "carte" && !ici) void positionActuelle().then(setIci);
          }}
          deuxColonnes
        />
      )}
      {vue === "carte" && (
        <>
          <CarteTournee
            points={arrets
              .filter((a) => a.latitude !== null && a.longitude !== null)
              .map((a) => ({ latitude: a.latitude as number, longitude: a.longitude as number, numero: a.ordre, libelle: a.revendeur_nom, couleur: couleurStatut[a.statut] }))}
            ici={ici}
          />
          {arrets.some((a) => a.latitude === null) && (
            <Texte doux petit>
              {t("tournee.sansPosition", { nombre: arrets.filter((a) => a.latitude === null).length })}
            </Texte>
          )}
        </>
      )}

      {arrets.map((a) => (
        <Carte key={a.id}>
          <View style={styles.entete}>
            <View style={[styles.numero, { backgroundColor: couleurStatut[a.statut] }]}>
              <Text style={styles.numeroTexte}>{a.ordre}</Text>
            </View>
            <View style={styles.titre}>
              <Text style={styles.nom}>{a.revendeur_nom}</Text>
              <Texte doux petit>
                {[t(`tournee.objets.${a.objet}`), a.zone_nom].filter(Boolean).join(" · ")}
              </Texte>
            </View>
            <Text style={[styles.statut, { color: couleurStatut[a.statut] }]}>{t(`tournee.statuts.${a.statut}`)}</Text>
          </View>
          {a.revendeur_adresse && (
            <Texte doux petit>
              {a.revendeur_adresse}
            </Texte>
          )}
          {a.statut === "saute" && a.motif_saut && (
            <Texte doux petit>
              {t("tournee.sauteMotif", { motif: t(`visite.motifs.${a.motif_saut}`) })}
            </Texte>
          )}
          {a.statut === "prevu" && ouverte && (
            <View style={styles.actions}>
              <View style={styles.action}>
                <Bouton titre={t("tournee.ouvrir")} onPress={() => ouvrir(a)} />
              </View>
              <View style={styles.action}>
                <Bouton titre={t("tournee.sauter")} variante="secondaire" onPress={() => setASauter(a)} />
              </View>
            </View>
          )}
          {aSauter?.id === a.id && (
            <View style={styles.saut}>
              <Texte>{t("tournee.sauterTitre")}</Texte>
              <Choix options={MOTIFS.map((m) => ({ valeur: m, libelle: t(`visite.motifs.${m}`) }))} valeur={motif} onChange={setMotif} />
              <Champ libelle={t("tournee.note")} value={note} onChangeText={setNote} multiline />
              <Bouton titre={t("tournee.confirmerSaut")} variante="danger" onPress={() => void sauter()} desactive={!motif} />
              <Bouton titre={t("tournee.annuler")} variante="secondaire" onPress={() => setASauter(null)} />
            </View>
          )}
        </Carte>
      ))}

      {ouverte && <Bouton titre={t("tournee.autre")} variante="secondaire" onPress={() => router.push("/choisir-revendeur")} />}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  entete: { flexDirection: "row", alignItems: "center", gap: 12 },
  numero: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  numeroTexte: { color: "#fff", fontWeight: "700", fontSize: 16 },
  titre: { flex: 1, gap: 2 },
  nom: { fontSize: 18, fontWeight: "700", color: couleurs.texte },
  statut: { fontSize: 14, fontWeight: "700" },
  actions: { flexDirection: "row", gap: 8 },
  action: { flex: 1 },
  saut: { gap: 10, borderTopWidth: 1, borderTopColor: couleurs.bordure, paddingTop: 12 },
});
