import { useAuth } from "@/lib/auth";
import { partagerPdf, recu } from "@/lib/documents";
import { formatDate, formatMontant } from "@/lib/format";
import { useSynchro } from "@/lib/synchro";
import { useTerrain } from "@/lib/use-terrain";
import { useVente } from "@/lib/use-vente";
import { encaisser, type Encaissement } from "@/lib/vente";
import { Bouton, Carte, Champ, Ecran, Ligne, Message, Texte, Titre } from "@/ui";
import { PAIEMENT_VIDE, paiementComplet, SaisiePaiement, type PaiementEnSaisie } from "@/ui/saisie-paiement";
import { couleurs } from "@/ui/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";

/**
 * Encaissement (cahier, 3.9 et 5.2) : montant, mode, référence et photo du
 * reçu ; réparti sur les commandes les plus anciennes ; « en attente »
 * jusqu'à la confirmation du siège ; reçu en PDF.
 */
export default function EncaissementEcran() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const vente = useVente();
  const params = useLocalSearchParams<{ revendeur: string; visite?: string }>();
  const [montant, setMontant] = useState("");
  const [paiement, setPaiement] = useState<PaiementEnSaisie>(PAIEMENT_VIDE);
  const [notes, setNotes] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [fait, setFait] = useState<Encaissement | null>(null);

  if (!terrain || !vente || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const r = terrain.portefeuille.find((x) => x.id === params.revendeur);
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));
  if (!r) return <Ecran><Bouton titre={t("commande.retour")} variante="secondaire" onPress={retour} /></Ecran>;

  if (fait) {
    return (
      <Ecran>
        <Titre>{t("encaissement.fait")}</Titre>
        <Message ton="succes">{t("encaissement.faitTexte", { numero: fait.numero, montant: formatMontant(fait.montant) })}</Message>
        <Texte doux petit>
          {t("encaissement.enAttente")}
        </Texte>
        <Bouton titre={t("encaissement.pdfRecu")} variante="secondaire" onPress={() => void partagerPdf(recu(vente.entreprise, fait), fait.numero)} />
        <Bouton titre={t("commande.terminer")} onPress={retour} />
      </Ecran>
    );
  }

  const impayes = vente.aPayer.filter((c) => c.revendeur_id === r.id);
  const du = impayes.reduce((s, c) => s + c.reste_du, 0);
  const valeur = Number(montant.replace(/\D/g, "")) || 0;
  // Répartition proposée : les plus anciennes d'abord.
  let reste = valeur;
  const repartition = impayes.map((c) => {
    const part = Math.min(Math.max(reste, 0), c.reste_du);
    reste -= part;
    return { ...c, part };
  });

  const valider = async () => {
    setErreur(null);
    if (valeur <= 0) return setErreur(t("encaissement.manqueMontant"));
    if (!paiementComplet(paiement)) return setErreur(t("commande.manquePaiement"));
    setEnCours(true);
    const e = await encaisser(profil, { revendeur: r, visiteId: params.visite ?? null, montant: valeur, paiement, notes });
    setEnCours(false);
    signaler();
    setFait(e);
  };

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{t("encaissement.titre", { nom: r.nom })}</Titre>
      <Carte>
        <Ligne libelle={t("fiche.doit")} valeur={formatMontant(du)} />
        <Ligne libelle={t("fiche.enRetard")} valeur={<Text style={r.en_retard > 0 ? styles.alerte : undefined}>{formatMontant(r.en_retard)}</Text>} />
      </Carte>
      <Champ libelle={t("encaissement.montant")} value={montant} onChangeText={setMontant} keyboardType="number-pad" placeholder="0" />
      {du > 0 && (
        <Bouton titre={t("encaissement.toutLeDu", { montant: formatMontant(du) })} variante="secondaire" onPress={() => setMontant(String(Math.round(du)))} />
      )}
      <SaisiePaiement modes={vente.modes} valeur={paiement} onChange={setPaiement} />

      {valeur > 0 && impayes.length > 0 && (
        <Carte>
          <Texte>{t("encaissement.repartition")}</Texte>
          {repartition
            .filter((c) => c.part > 0)
            .map((c) => (
              <Ligne key={c.id} libelle={`${c.numero} · ${formatDate(c.date_commande)}`} valeur={formatMontant(c.part)} />
            ))}
          {reste > 0 && <Texte doux petit>{t("encaissement.avance", { montant: formatMontant(reste) })}</Texte>}
        </Carte>
      )}

      <Champ libelle={t("commande.notes")} value={notes} onChangeText={setNotes} multiline />
      {erreur && <Message ton="erreur">{erreur}</Message>}
      <Bouton titre={t("encaissement.valider")} onPress={() => void valider()} enCours={enCours} />
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  alerte: { color: couleurs.erreur, fontWeight: "700" },
});
