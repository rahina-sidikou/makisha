import { useAuth } from "@/lib/auth";
import { useSynchro } from "@/lib/synchro";
import { arriver, estNouveauDuJour, MOTIFS, prendrePhoto, terminerVisite, type MotifSansResultat, type Objet } from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { useVente } from "@/lib/use-vente";
import { Bouton, Carte, Champ, Choix, Ecran, Message, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Linking, Pressable, StyleSheet, Text, View } from "react-native";

const chiffres = (telephone: string) => {
  const d = telephone.replace(/\D/g, "");
  return d.length === 8 ? `227${d}` : d;
};

/**
 * Visite (cahier, 3.11 et 5.2) : « Je suis arrivé » (position comparée au
 * point de vente), photo et motif si le passage n'est pas confirmé, puis
 * « Fin de visite » avec un résultat ou un motif.
 */
export default function VisiteEcran() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const vente = useVente();
  const params = useLocalSearchParams<{ revendeur: string; arret?: string; objet?: Objet }>();
  const [enCours, setEnCours] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [justification, setJustification] = useState("");
  const [note, setNote] = useState("");
  const [motif, setMotif] = useState<MotifSansResultat | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  if (!terrain || !vente || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const { journee, tournee, portefeuille, enCours: visite } = terrain;
  const arret = tournee?.arrets.find((a) => a.id === params.arret) ?? null;
  const fiche = portefeuille.find((r) => r.id === params.revendeur);
  const revendeur = fiche ?? (arret
    ? { id: arret.revendeur_id, nom: arret.revendeur_nom, adresse: arret.revendeur_adresse, latitude: arret.latitude, longitude: arret.longitude, telephone: "", zone_nom: arret.zone_nom }
    : null);
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));

  if (!revendeur) {
    return (
      <Ecran>
        <Bouton titre={t("visite.retour")} variante="secondaire" onPress={retour} />
      </Ecran>
    );
  }
  const ailleurs = visite && visite.revendeur_id !== revendeur.id ? visite : null;
  const ici = visite && visite.revendeur_id === revendeur.id ? visite : null;
  // Ce qui a été fait pendant la visite (commande, encaissement…) en est le résultat ;
  // un nouveau revendeur créé aujourd'hui par ce commercial aussi.
  const faits = ici ? (vente.resultats[ici.id] ?? []) : [];
  const nouveau = Boolean(fiche && estNouveauDuJour(fiche, profil.id));
  const dejaUnResultat = nouveau || faits.length > 0;
  const aLivrer = vente.livraisons.filter((l) => l.revendeur_id === revendeur.id);
  const ouvrir = (pathname: "/commande" | "/encaissement" | "/releve") => router.push({ pathname, params: { revendeur: revendeur.id, visite: ici?.id } });

  const pointer = async () => {
    setEnCours(true);
    await arriver(profil.id, revendeur, params.objet ?? arret?.objet ?? "suivi", arret?.id ?? null);
    setEnCours(false);
    signaler();
  };

  const photographier = async () => {
    setErreur(null);
    const prise = await prendrePhoto().catch(() => null);
    if (prise) setPhoto(prise);
    else setErreur(t("visite.photoRefusee"));
  };

  const finir = async () => {
    if (!ici) return;
    setErreur(null);
    if (!ici.confirme && (!photo || justification.trim() === "")) return setErreur(t("visite.manquePhoto"));
    if (!motif && !dejaUnResultat) return setErreur(t("visite.manqueMotif"));
    setEnCours(true);
    await terminerVisite(ici, { motif, note, justification, photoBase64: photo });
    setEnCours(false);
    signaler();
    retour();
  };

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("visite.retour")}</Text>
      </Pressable>
      <Titre>{revendeur.nom}</Titre>
      <Texte doux>{[revendeur.zone_nom, revendeur.adresse].filter(Boolean).join(" · ") || "—"}</Texte>
      {revendeur.telephone !== "" && (
        <View style={styles.contacts}>
          <View style={styles.contact}>
            <Bouton titre={t("visite.appeler")} variante="secondaire" onPress={() => void Linking.openURL(`tel:+${chiffres(revendeur.telephone)}`)} />
          </View>
          <View style={styles.contact}>
            <Bouton titre={t("visite.whatsapp")} variante="secondaire" onPress={() => void Linking.openURL(`https://wa.me/${chiffres(revendeur.telephone)}`)} />
          </View>
        </View>
      )}

      {ailleurs ? (
        <Message ton="attention">{t("visite.autreVisite", { nom: ailleurs.revendeur_nom })}</Message>
      ) : !ici ? (
        <>
          {revendeur.latitude === null && <Message ton="info">{t("visite.sansPosition")}</Message>}
          <Texte doux>{t("visite.arriverAide")}</Texte>
          <Bouton titre={t("visite.arriver")} onPress={() => void pointer()} enCours={enCours} desactive={!journee || Boolean(journee.fin_le)} />
        </>
      ) : (
        <>
          {ici.confirme ? (
            <Message ton="succes">
              {ici.distance_m !== null ? t("visite.confirme", { distance: ici.distance_m }) : t("visite.confirmeSansDistance")}
            </Message>
          ) : (
            <Message ton="attention">{t(`visite.raisons.${ici.raison ?? "sans_gps"}`, { distance: ici.distance_m ?? "?" })}</Message>
          )}

          {!ici.confirme && (
            <Carte>
              <Texte>{t("visite.preuve")}</Texte>
              {photo && <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={styles.photo} />}
              <Bouton titre={photo ? t("visite.refaire") : t("visite.photo")} variante={photo ? "secondaire" : "principal"} onPress={() => void photographier()} />
              <Champ libelle={t("visite.justification")} value={justification} onChangeText={setJustification} multiline />
            </Carte>
          )}

          <Carte>
            <Texte>{t("visite.faire")}</Texte>
            {fiche && (
              <>
                <Bouton titre={t("visite.commande")} onPress={() => ouvrir("/commande")} />
                <Bouton titre={t("visite.encaissement")} variante="secondaire" onPress={() => ouvrir("/encaissement")} />
                <Bouton titre={t("visite.releve")} variante="secondaire" onPress={() => ouvrir("/releve")} />
              </>
            )}
            {aLivrer.map((l) => (
              <Bouton
                key={l.id}
                titre={t("visite.livrer", { numero: l.commande_numero })}
                variante="secondaire"
                onPress={() => router.push({ pathname: "/livraison", params: { id: l.id, visite: ici.id } })}
              />
            ))}
            {faits.length > 0 && (
              <View style={styles.faits}>
                {faits.map((f, i) => {
                  const [quoi, numero] = f.split(":");
                  return (
                    <Texte key={i} petit>
                      ✔ {t(`visite.fait.${quoi}`, { numero: numero ?? "" })}
                    </Texte>
                  );
                })}
              </View>
            )}
          </Carte>

          <Champ libelle={t("visite.note")} value={note} onChangeText={setNote} multiline />
          {dejaUnResultat ? (
            <Message ton="info">{nouveau && faits.length === 0 ? t("visite.nouveauRevendeur") : t("visite.resultatFacultatif")}</Message>
          ) : (
            <>
              <Texte>{t("visite.resultat")}</Texte>
              <Choix options={MOTIFS.map((m) => ({ valeur: m, libelle: t(`visite.motifs.${m}`) }))} valeur={motif} onChange={setMotif} />
            </>
          )}
          {erreur && <Message ton="erreur">{erreur}</Message>}
          <Bouton titre={t("visite.terminer")} onPress={() => void finir()} enCours={enCours} />
        </>
      )}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  contacts: { flexDirection: "row", gap: 8 },
  contact: { flex: 1 },
  photo: { width: "100%", height: 200, borderRadius: 12 },
  faits: { gap: 4, paddingTop: 4 },
});
