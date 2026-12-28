import { useAuth } from "@/lib/auth";
import { useSynchro } from "@/lib/synchro";
import { demarrerJournee, terminerJournee } from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { Bouton, Carte, Ecran, Ligne, Message, Texte, Titre } from "@/ui";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

// Dates et heures en français : le haoussa et le zarma n'en ont pas dans le téléphone.
const heure = (iso: string) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Accueil — Ma journée (cahier, 5.2) : démarrer, suivre, terminer, bilan. */
export default function Journee() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { compteurs, signaler } = useSynchro();
  const terrain = useTerrain();
  const [enCours, setEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [sansGps, setSansGps] = useState(false);
  const aEnvoyer = compteurs.enAttente + compteurs.erreurs;
  const jour = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  if (!terrain || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const { journee, tournee, visites, enCours: visiteOuverte } = terrain;
  const arrets = tournee?.arrets ?? [];
  const faits = arrets.filter((a) => a.statut === "fait").length;
  const terminees = visites.filter((v) => v.depart_le);

  const demarrer = async () => {
    setEnCours(true);
    const { avecPosition } = await demarrerJournee(profil.id);
    setEnCours(false);
    setSansGps(!avecPosition);
    signaler();
  };

  const terminer = async () => {
    if (!journee) return;
    setEnCours(true);
    await terminerJournee(profil.id, journee);
    setEnCours(false);
    setConfirmer(false);
    signaler();
  };

  return (
    <Ecran>
      <Titre>{t("journee.bonjour", { nom: profil.nom_complet.split(" ")[0] })}</Titre>
      <Texte doux>{jour}</Texte>

      {!journee ? (
        <>
          <Carte>
            <Texte>{t("journee.pasCommencee")}</Texte>
          </Carte>
          <Bouton titre={t("journee.demarrer")} onPress={() => void demarrer()} enCours={enCours} />
        </>
      ) : (
        <>
          <Message ton={journee.fin_le ? "info" : "succes"}>
            {journee.fin_le ? t("journee.terminee", { heure: heure(journee.fin_le) }) : t("journee.commencee", { heure: heure(journee.debut_le) })}
          </Message>
          {sansGps && <Message ton="attention">{t("journee.gpsRefuse")}</Message>}

          {visiteOuverte && !journee.fin_le && (
            <Carte>
              <Texte>{t("journee.enCours", { nom: visiteOuverte.revendeur_nom })}</Texte>
              <Bouton titre={t("journee.reprendre")} onPress={() => router.push({ pathname: "/visite", params: { revendeur: visiteOuverte.revendeur_id } })} />
            </Carte>
          )}

          <Carte>
            <Texte>{journee.fin_le ? t("journee.bilan") : t("journee.resume")}</Texte>
            {journee.fin_le && <Ligne libelle={t("journee.heures")} valeur={t("journee.heuresValeur", { debut: heure(journee.debut_le), fin: heure(journee.fin_le) })} />}
            {tournee ? (
              <Ligne libelle={t("journee.arrets")} valeur={t("journee.arretsValeur", { faits, total: arrets.length })} />
            ) : (
              <Texte doux petit>
                {t("journee.sansTournee")}
              </Texte>
            )}
            <Ligne libelle={t("journee.visites")} valeur={String(terminees.length)} />
            <Texte doux petit>
              {t("journee.confirmees", { nombre: terminees.filter((v) => v.confirme).length })}
            </Texte>
            {journee.fin_le && (
              <>
                <Ligne libelle={t("journee.nonConfirmees")} valeur={String(terminees.filter((v) => !v.confirme).length)} />
                <Ligne libelle={t("journee.sansResultat")} valeur={String(terminees.filter((v) => v.motif_sans_resultat).length)} />
                <Ligne libelle={t("journee.sautes")} valeur={String(arrets.filter((a) => a.statut === "saute").length)} />
                <Texte doux petit>
                  {t("journee.ventesBientot")}
                </Texte>
              </>
            )}
          </Carte>

          {!journee.fin_le && (
            <>
              <Bouton titre={t("journee.voirTournee")} variante="secondaire" onPress={() => router.navigate("/tournee")} />
              {confirmer ? (
                <Carte>
                  <Texte>{t("journee.terminerTitre")}</Texte>
                  <Texte doux petit>
                    {visiteOuverte ? t("journee.visiteOuverte") : t("journee.terminerTexte")}
                  </Texte>
                  <View style={{ gap: 8 }}>
                    <Bouton titre={t("journee.oui")} variante="danger" onPress={() => void terminer()} enCours={enCours} desactive={Boolean(visiteOuverte)} />
                    <Bouton titre={t("journee.annuler")} variante="secondaire" onPress={() => setConfirmer(false)} />
                  </View>
                </Carte>
              ) : (
                <Bouton titre={t("journee.terminer")} variante="danger" onPress={() => setConfirmer(true)} />
              )}
            </>
          )}
        </>
      )}

      <Message ton={aEnvoyer > 0 ? (compteurs.erreurs > 0 ? "erreur" : "attention") : "succes"}>{t("journee.enAttente", { nombre: aEnvoyer })}</Message>
      {aEnvoyer > 0 && <Bouton titre={t("journee.voirEnvoi")} variante="secondaire" onPress={() => router.navigate("/synchronisation")} />}
    </Ecran>
  );
}
