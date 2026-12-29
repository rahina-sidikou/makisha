import { useAuth } from "@/lib/auth";
import { useSynchro } from "@/lib/synchro";
import {
  creerRevendeur,
  memeTelephone,
  positionActuelle,
  prendrePhoto,
  TYPES_PDV,
  type Position,
  type Revendeur,
  type TypePdv,
  type Zone,
} from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { Bouton, Carte, Champ, Choix, Ecran, Message, Texte, Titre } from "@/ui";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text } from "react-native";

const sansAccents = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Nouveau revendeur (cahier, 3.2 et 5.2) : créé devant la boutique, avec sa
 * position et une photo ; il part au siège à la prochaine synchronisation.
 */
export default function NouveauRevendeurEcran() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const [nom, setNom] = useState("");
  const [gerant, setGerant] = useState("");
  const [telephone, setTelephone] = useState("");
  const [adresse, setAdresse] = useState("");
  const [type, setType] = useState<TypePdv>("boutique");
  const [zone, setZone] = useState<Pick<Zone, "id" | "nom"> | null>(null);
  const [choixZone, setChoixZone] = useState(false);
  const [rechercheZone, setRechercheZone] = useState("");
  const [position, setPosition] = useState<Position | null>(null);
  const [sansPosition, setSansPosition] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const [doublonVu, setDoublonVu] = useState(false);
  const [enCours, setEnCours] = useState<"position" | "enregistrer" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [cree, setCree] = useState<Revendeur | null>(null);

  if (!terrain || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/revendeurs"));
  const journeeOuverte = Boolean(terrain.journee && !terrain.journee.fin_le);

  if (cree) {
    return (
      <Ecran>
        <Titre>{t("nouveauRevendeur.titre")}</Titre>
        <Message ton="succes">{t("nouveauRevendeur.fait", { nom: cree.nom })}</Message>
        {journeeOuverte && (
          <Bouton
            titre={t("nouveauRevendeur.visiter")}
            onPress={() => router.replace({ pathname: "/visite", params: { revendeur: cree.id, objet: "prospection" } })}
          />
        )}
        <Bouton titre={t("nouveauRevendeur.plusTard")} variante="secondaire" onPress={retour} />
      </Ecran>
    );
  }

  // Zone du commercial par défaut, sinon celle choisie.
  const parDefaut = profil.zone_id ? { id: profil.zone_id, nom: profil.zone_nom ?? "" } : null;
  const zoneChoisie = zone ?? parDefaut;
  const parents = new Map(terrain.zones.map((z) => [z.id, z.nom]));
  const cleZone = sansAccents(rechercheZone.trim());
  const zonesTrouvees = cleZone.length < 2 ? [] : terrain.zones.filter((z) => sansAccents(z.nom).includes(cleZone)).slice(0, 8);

  const doublons = memeTelephone(terrain.portefeuille, telephone);
  const chiffres = telephone.replace(/\D/g, "");

  const prendrePosition = async () => {
    setEnCours("position");
    const p = await positionActuelle();
    setEnCours(null);
    setPosition(p);
    setSansPosition(!p);
  };

  const photographier = async () => {
    setErreur(null);
    const prise = await prendrePhoto().catch(() => null);
    if (prise) setPhoto(prise);
    else setErreur(t("nouveauRevendeur.photoRefusee"));
  };

  const enregistrer = async () => {
    setErreur(null);
    if (nom.trim() === "" || chiffres.length !== 8) return setErreur(t("nouveauRevendeur.manque"));
    if (doublons.length > 0 && !doublonVu) return setDoublonVu(true);
    setEnCours("enregistrer");
    const r = await creerRevendeur(profil.id, {
      nom,
      nom_gerant: gerant,
      telephone: chiffres,
      type_pdv: type,
      zone_id: zoneChoisie?.id ?? null,
      zone_nom: zoneChoisie?.nom ?? null,
      adresse,
      position,
      photoBase64: photo,
    });
    setEnCours(null);
    signaler();
    setCree(r);
  };

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("fiche.retour")}</Text>
      </Pressable>
      <Titre>{t("nouveauRevendeur.titre")}</Titre>
      <Texte doux>{t("nouveauRevendeur.aide")}</Texte>

      <Champ libelle={t("nouveauRevendeur.nom")} value={nom} onChangeText={setNom} autoCapitalize="words" />
      <Champ
        libelle={t("nouveauRevendeur.telephone")}
        value={telephone}
        onChangeText={(v) => {
          setTelephone(v);
          setDoublonVu(false);
        }}
        keyboardType="phone-pad"
        placeholder="90 00 00 00"
      />
      {doublons.length > 0 && <Message ton="attention">{t("nouveauRevendeur.doublon", { noms: doublons.map((d) => d.nom).join(", ") })}</Message>}
      <Champ libelle={t("nouveauRevendeur.gerant")} value={gerant} onChangeText={setGerant} autoCapitalize="words" />

      <Texte>{t("nouveauRevendeur.type")}</Texte>
      <Choix options={TYPES_PDV.map((v) => ({ valeur: v, libelle: t(`nouveauRevendeur.types.${v}`) }))} valeur={type} onChange={setType} deuxColonnes />

      <Carte>
        <Texte>{t("nouveauRevendeur.zone")}</Texte>
        {!choixZone ? (
          <>
            <Text style={styles.valeur}>{zoneChoisie?.nom || "—"}</Text>
            <Bouton titre={t("nouveauRevendeur.changerZone")} variante="secondaire" onPress={() => setChoixZone(true)} />
          </>
        ) : (
          <>
            <Champ libelle={t("nouveauRevendeur.zoneRecherche")} value={rechercheZone} onChangeText={setRechercheZone} autoFocus />
            {zonesTrouvees.map((z) => (
              <Pressable
                key={z.id}
                accessibilityRole="button"
                style={styles.zone}
                onPress={() => {
                  setZone(z);
                  setChoixZone(false);
                  setRechercheZone("");
                }}
              >
                <Text style={styles.valeur}>{z.nom}</Text>
                <Texte doux petit>
                  {[t(`nouveauRevendeur.niveaux.${z.niveau}`), z.parent_id ? parents.get(z.parent_id) : null].filter(Boolean).join(" · ")}
                </Texte>
              </Pressable>
            ))}
          </>
        )}
      </Carte>

      <Champ libelle={t("nouveauRevendeur.adresse")} value={adresse} onChangeText={setAdresse} />

      <Carte>
        <Texte>{t("nouveauRevendeur.position")}</Texte>
        {position ? (
          <Message ton="succes">
            {position.precision !== null
              ? t("nouveauRevendeur.positionPrise", { precision: Math.round(position.precision) })
              : t("nouveauRevendeur.positionPriseSans")}
          </Message>
        ) : (
          sansPosition && <Message ton="attention">{t("nouveauRevendeur.sansPosition")}</Message>
        )}
        <Bouton
          titre={t("nouveauRevendeur.prendrePosition")}
          variante={position ? "secondaire" : "principal"}
          onPress={() => void prendrePosition()}
          enCours={enCours === "position"}
        />
      </Carte>

      <Carte>
        <Texte>{t("nouveauRevendeur.photo")}</Texte>
        {photo && <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={styles.photo} />}
        <Bouton titre={photo ? t("visite.refaire") : t("nouveauRevendeur.prendrePhoto")} variante="secondaire" onPress={() => void photographier()} />
      </Carte>

      {erreur && <Message ton="erreur">{erreur}</Message>}
      <Bouton
        titre={doublonVu ? t("nouveauRevendeur.creerQuandMeme") : t("nouveauRevendeur.enregistrer")}
        onPress={() => void enregistrer()}
        enCours={enCours === "enregistrer"}
      />
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  valeur: { fontSize: 17, fontWeight: "600", color: couleurs.texte },
  zone: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: couleurs.bordure },
  photo: { width: "100%", height: 200, borderRadius: 12 },
});
