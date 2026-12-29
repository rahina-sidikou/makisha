import { useAuth } from "@/lib/auth";
import { bilan, partagerPdf } from "@/lib/documents";
import { formatMontant } from "@/lib/format";
import { useSynchro } from "@/lib/synchro";
import { aujourdhui, demarrerJournee, estNouveauDuJour, jourNiamey, terminerJournee } from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { alertesDuTelephone, useVente } from "@/lib/use-vente";
import { Bouton, Carte, Ecran, Ligne, Message, Texte, Titre } from "@/ui";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";

// Dates et heures en français : le haoussa et le zarma n'en ont pas dans le téléphone.
const heure = (iso: string) => new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(iso));

/** Accueil — Ma journée (cahier, 5.2) : démarrer, suivre, terminer, bilan. */
export default function Journee() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { compteurs, signaler } = useSynchro();
  const terrain = useTerrain();
  const vente = useVente();
  const [enCours, setEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const [sansGps, setSansGps] = useState(false);
  const aEnvoyer = compteurs.enAttente + compteurs.erreurs;
  const jour = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  if (!terrain || !vente || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const { journee, tournee, visites, enCours: visiteOuverte } = terrain;
  const arrets = tournee?.arrets ?? [];
  const faits = arrets.filter((a) => a.statut === "fait").length;
  const terminees = visites.filter((v) => v.depart_le);

  // Ventes et encaissements du jour (cahier, 3.11 : bilan de journée).
  const auj = aujourdhui();
  const ventes = vente.commandes.filter((c) => c.agent_id === profil.id && c.date_commande === auj && c.statut !== "devis" && c.statut !== "annulee");
  const totalVentes = ventes.reduce((s, c) => s + c.montant_total, 0);
  const encaisses = vente.encaissements.filter((e) => jourNiamey(e.encaisse_le) === auj && e.statut !== "rejete");
  const parMode = [...new Set(encaisses.map((e) => e.mode_libelle))].map((m) => ({ mode: m, total: encaisses.filter((e) => e.mode_libelle === m).reduce((s, e) => s + e.montant, 0) }));
  const livrees = new Set(vente.mouvements.filter((m) => m.type === "livraison" && m.commande_numero && jourNiamey(m.effectue_le) === auj).map((m) => m.commande_numero)).size;
  const nouveaux = terrain.portefeuille.filter((r) => estNouveauDuJour(r, profil.id)).length;
  const enAttenteVentes = vente.commandes.filter((c) => c.local && c.statut !== "devis").reduce((s, c) => s + c.montant_total, 0);
  const objectif = vente.objectif && vente.objectif.chiffre_affaires > 0 ? vente.objectif : null;
  const realise = (objectif?.realise ?? 0) + enAttenteVentes;
  const nouvellesAlertes = alertesDuTelephone(vente).filter((a) => !vente.vues.includes(a.id)).length;

  const lignesBilan = () => [
    { libelle: t("journee.heures"), valeur: journee?.fin_le ? t("journee.heuresValeur", { debut: heure(journee.debut_le), fin: heure(journee.fin_le) }) : "—" },
    { libelle: t("journee.visites"), valeur: String(terminees.length) },
    { libelle: t("journee.confirmeesLigne"), valeur: String(terminees.filter((v) => v.confirme).length) },
    { libelle: t("journee.nonConfirmees"), valeur: String(terminees.filter((v) => !v.confirme).length) },
    { libelle: t("journee.sansResultat"), valeur: String(terminees.filter((v) => v.motif_sans_resultat).length) },
    { libelle: t("journee.commandes"), valeur: t("journee.commandesValeur", { nombre: ventes.length, montant: formatMontant(totalVentes) }) },
    ...parMode.map((m) => ({ libelle: t("journee.encaisseMode", { mode: m.mode }), valeur: formatMontant(m.total) })),
    { libelle: t("journee.livraisons"), valeur: String(livrees) },
    { libelle: t("journee.nouveaux"), valeur: String(nouveaux) },
    { libelle: t("journee.arrets"), valeur: t("journee.arretsValeur", { faits, total: arrets.length }) },
    { libelle: t("journee.sautes"), valeur: String(arrets.filter((a) => a.statut === "saute").length) },
  ];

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
            <Ligne libelle={t("journee.ventes")} valeur={t("journee.commandesValeur", { nombre: ventes.length, montant: formatMontant(totalVentes) })} />
            <Ligne libelle={t("journee.encaisse")} valeur={formatMontant(encaisses.reduce((s, e) => s + e.montant, 0))} />
            {objectif && (
              <Ligne libelle={t("journee.objectif")} valeur={t("journee.objectifValeur", { realise: formatMontant(realise), pct: Math.round((realise / objectif.chiffre_affaires) * 100) })} />
            )}
            {journee.fin_le && (
              <>
                <Ligne libelle={t("journee.nonConfirmees")} valeur={String(terminees.filter((v) => !v.confirme).length)} />
                <Ligne libelle={t("journee.sansResultat")} valeur={String(terminees.filter((v) => v.motif_sans_resultat).length)} />
                {parMode.map((m) => (
                  <Ligne key={m.mode} libelle={t("journee.encaisseMode", { mode: m.mode })} valeur={formatMontant(m.total)} />
                ))}
                <Ligne libelle={t("journee.livraisons")} valeur={String(livrees)} />
                <Ligne libelle={t("journee.nouveaux")} valeur={String(nouveaux)} />
                <Ligne libelle={t("journee.sautes")} valeur={String(arrets.filter((a) => a.statut === "saute").length)} />
                <Bouton
                  titre={t("journee.bilanPdf")}
                  variante="secondaire"
                  onPress={() => void partagerPdf(bilan(vente.entreprise, { agent: profil.nom_complet, jour: journee.jour, lignes: lignesBilan() }), t("journee.bilan"))}
                />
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

      <View style={styles.raccourcis}>
        <View style={styles.raccourci}>
          <Bouton titre={t("journee.livraisonsAFaire", { nombre: vente.livraisons.length })} variante="secondaire" onPress={() => router.push("/livraisons")} />
        </View>
        <View style={styles.raccourci}>
          <Bouton titre={t("journee.monStock")} variante="secondaire" onPress={() => router.push("/stock")} />
        </View>
        <View style={styles.raccourci}>
          <Bouton titre={t("journee.alertes", { nombre: nouvellesAlertes })} variante={nouvellesAlertes > 0 ? "principal" : "secondaire"} onPress={() => router.push("/alertes")} />
        </View>
        <View style={styles.raccourci}>
          <Bouton titre={t("journee.documents")} variante="secondaire" onPress={() => router.push("/documents")} />
        </View>
      </View>

      <Message ton={aEnvoyer > 0 ? (compteurs.erreurs > 0 ? "erreur" : "attention") : "succes"}>{t("journee.enAttente", { nombre: aEnvoyer })}</Message>
      {aEnvoyer > 0 && <Bouton titre={t("journee.voirEnvoi")} variante="secondaire" onPress={() => router.navigate("/synchronisation")} />}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  raccourcis: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  raccourci: { flexBasis: "47%", flexGrow: 1 },
});
