import { useAuth } from "@/lib/auth";
import { bonDeLivraison, partagerPdf } from "@/lib/documents";
import { formatTelephone } from "@/lib/format";
import { useSynchro } from "@/lib/synchro";
import { useVente } from "@/lib/use-vente";
import { validerLivraison, type LivraisonAFaire } from "@/lib/vente";
import { Bouton, Carte, Champ, Choix, Ecran, Message, Texte, Titre } from "@/ui";
import { Quantite } from "@/ui/quantite";
import { REMISE_VIDE, remiseComplete, SaisieRemise } from "@/ui/saisie-remise";
import { couleurs } from "@/ui/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

/**
 * Livraison (cahier, 3.7 et 5.2) : quantités remises ligne par ligne,
 * signature sur l'écran ou photo, nom du réceptionnaire ; ou échec avec
 * motif. La marchandise sort de son stock embarqué.
 */
export default function LivraisonEcran() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { signaler } = useSynchro();
  const vente = useVente();
  const params = useLocalSearchParams<{ id: string; visite?: string }>();
  const [quantites, setQuantites] = useState<Record<string, number>>({});
  const [issue, setIssue] = useState<"livree" | "echec">("livree");
  const [motif, setMotif] = useState("");
  const [remise, setRemise] = useState(REMISE_VIDE);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [fait, setFait] = useState<{ livraison: LivraisonAFaire; statut: string } | null>(null);

  if (!vente || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));

  if (fait) {
    return (
      <Ecran>
        <Titre>{t(`livraison.statuts.${fait.statut}`)}</Titre>
        <Message ton={fait.statut === "echouee" ? "attention" : "succes"}>{t("livraison.faitTexte", { numero: fait.livraison.commande_numero })}</Message>
        {fait.statut !== "echouee" && (
          <Bouton
            titre={t("livraison.pdfBon")}
            variante="secondaire"
            onPress={() => void partagerPdf(bonDeLivraison(vente.entreprise, fait.livraison, quantites, remise.nom_receptionnaire.trim() || null, remise.signaturePng), fait.livraison.commande_numero)}
          />
        )}
        <Bouton titre={t("commande.terminer")} onPress={retour} />
      </Ecran>
    );
  }

  const l = vente.livraisons.find((x) => x.id === params.id);
  if (!l) return <Ecran><Bouton titre={t("commande.retour")} variante="secondaire" onPress={retour} /></Ecran>;
  const remis = (id: string, reste: number) => quantites[id] ?? reste;
  const rienRemis = l.lignes.every((x) => remis(x.id, x.reste_a_livrer) === 0);

  const valider = async () => {
    setErreur(null);
    if (issue === "echec" && motif.trim() === "") return setErreur(t("livraison.manqueMotif"));
    if (issue === "livree" && rienRemis) return setErreur(t("livraison.rienRemis"));
    if (issue === "livree" && !remiseComplete(remise)) return setErreur(t("commande.manqueRemise"));
    setEnCours(true);
    const statut = await validerLivraison(profil, { livraison: l, visiteId: params.visite ?? null, echec: issue === "echec", motif, quantites, remise: issue === "livree" ? remise : null });
    setEnCours(false);
    signaler();
    setFait({ livraison: l, statut });
  };

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{l.revendeur_nom}</Titre>
      <Texte doux>{[l.commande_numero, l.revendeur_telephone ? formatTelephone(l.revendeur_telephone) : null].filter(Boolean).join(" · ")}</Texte>

      <Choix
        options={[
          { valeur: "livree" as const, libelle: t("livraison.livrer") },
          { valeur: "echec" as const, libelle: t("livraison.echec") },
        ]}
        valeur={issue}
        onChange={setIssue}
        deuxColonnes
      />

      {issue === "echec" ? (
        <Champ libelle={t("livraison.motif")} value={motif} onChangeText={setMotif} multiline />
      ) : (
        <>
          <Carte>
            <Texte>{t("livraison.quantites")}</Texte>
            {l.lignes.map((x) => (
              <View key={x.id} style={styles.ligne}>
                <View style={styles.flex}>
                  <Text style={styles.nom}>{x.produit_nom}</Text>
                  <Texte doux petit>
                    {t("livraison.reste", { quantite: x.reste_a_livrer, unite: x.unite })}
                  </Texte>
                </View>
                <Quantite valeur={remis(x.id, x.reste_a_livrer)} max={x.reste_a_livrer} onChange={(v) => setQuantites({ ...quantites, [x.id]: v })} />
              </View>
            ))}
            {l.lignes.some((x) => remis(x.id, x.reste_a_livrer) < x.reste_a_livrer) && !rienRemis && (
              <Message ton="info">{t("livraison.partielle")}</Message>
            )}
          </Carte>
          <Carte>
            <SaisieRemise valeur={remise} onChange={setRemise} />
          </Carte>
        </>
      )}

      {erreur && <Message ton="erreur">{erreur}</Message>}
      <Bouton titre={issue === "echec" ? t("livraison.validerEchec") : t("livraison.valider")} variante={issue === "echec" ? "danger" : "principal"} onPress={() => void valider()} enCours={enCours} />
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  ligne: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  flex: { flex: 1 },
  nom: { fontSize: 16, fontWeight: "700", color: couleurs.texte },
});
