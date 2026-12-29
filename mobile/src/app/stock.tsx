import { useAuth } from "@/lib/auth";
import { formatDate, formatHeure } from "@/lib/format";
import { useSynchro } from "@/lib/synchro";
import { prendrePhoto, type Revendeur } from "@/lib/terrain";
import { useTerrain } from "@/lib/use-terrain";
import { useVente } from "@/lib/use-vente";
import { declarerMouvement } from "@/lib/vente";
import { Bouton, Carte, Champ, Choix, Ecran, Message, Texte, Titre } from "@/ui";
import { Quantite } from "@/ui/quantite";
import { couleurs } from "@/ui/theme";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";

const sansAccents = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const nombre = (q: number) => String(q).replace(".", ",");

/**
 * Mon stock (cahier, 3.8 et 5.2) : stock embarqué par produit et par lot ;
 * retour d'un revendeur ou perte (motif, photo) ; historique des mouvements.
 */
export default function MonStock() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const vente = useVente();
  const [saisie, setSaisie] = useState<"retour" | "perte" | null>(null);
  const [produitId, setProduitId] = useState<string | null>(null);
  const [quantite, setQuantite] = useState(1);
  const [revendeur, setRevendeur] = useState<Revendeur | null>(null);
  const [recherche, setRecherche] = useState("");
  const [motif, setMotif] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  if (!terrain || !vente || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));

  // Un produit : tous ses lots ensemble, puis le détail par lot.
  const produits = [...new Set(vente.stock.map((l) => l.produit_id))].map((id) => {
    const lots = vente.stock.filter((l) => l.produit_id === id);
    return { id, nom: lots[0].produit_nom, unite: lots[0].unite, total: lots.reduce((s, l) => s + l.quantite, 0), lots };
  });
  const choixProduits = saisie === "perte" ? produits.map((p) => ({ valeur: p.id, libelle: p.nom })) : vente.catalogue.produits.map((p) => ({ valeur: p.id, libelle: p.nom }));
  const cle = sansAccents(recherche.trim());
  const revendeurs = cle.length < 2 ? [] : terrain.portefeuille.filter((r) => sansAccents(`${r.nom} ${r.code ?? ""}`).includes(cle)).slice(0, 6);

  const fermer = () => {
    setSaisie(null);
    setProduitId(null);
    setQuantite(1);
    setRevendeur(null);
    setRecherche("");
    setMotif("");
    setPhoto(null);
    setErreur(null);
  };

  const valider = async () => {
    setErreur(null);
    const produit = vente.catalogue.produits.find((p) => p.id === produitId);
    if (!saisie || !produit || quantite <= 0) return setErreur(t("stock.manqueProduit"));
    if (saisie === "retour" && !revendeur) return setErreur(t("stock.manqueRevendeur"));
    if (saisie === "perte" && motif.trim() === "") return setErreur(t("stock.manqueMotif"));
    setEnCours(true);
    await declarerMouvement(profil, { type: saisie, produit, quantite, revendeur, motif, photoBase64: photo });
    setEnCours(false);
    signaler();
    fermer();
  };

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{t("stock.titre")}</Titre>

      {produits.length === 0 ? (
        <Texte doux>{t("stock.vide")}</Texte>
      ) : (
        <Carte>
          {produits.map((p) => (
            <View key={p.id} style={styles.produit}>
              <View style={styles.ligne}>
                <Text style={styles.nom}>{p.nom}</Text>
                <Text style={[styles.quantite, p.total < 0 && styles.negatif]}>
                  {nombre(p.total)} {p.unite}
                </Text>
              </View>
              {p.lots.filter((l) => l.numero_lot).map((l) => (
                <Texte key={l.lot_id ?? "sans"} doux petit>
                  {t("stock.lot", { lot: l.numero_lot, quantite: nombre(l.quantite) })}
                  {l.date_peremption ? ` · ${t("stock.perime", { date: formatDate(l.date_peremption) })}` : ""}
                </Texte>
              ))}
              {p.total < 0 && <Texte petit>{t("stock.negatif")}</Texte>}
            </View>
          ))}
        </Carte>
      )}

      {saisie === null ? (
        <View style={styles.actions}>
          <View style={styles.flex}>
            <Bouton titre={t("stock.retour")} variante="secondaire" onPress={() => setSaisie("retour")} />
          </View>
          <View style={styles.flex}>
            <Bouton titre={t("stock.perte")} variante="secondaire" onPress={() => setSaisie("perte")} />
          </View>
        </View>
      ) : (
        <Carte>
          <Texte>{saisie === "retour" ? t("stock.retourTitre") : t("stock.perteTitre")}</Texte>
          <Choix options={choixProduits} valeur={produitId} onChange={setProduitId} deuxColonnes />
          <View style={styles.ligne}>
            <Texte>{t("stock.quantite")}</Texte>
            <Quantite valeur={quantite} onChange={setQuantite} />
          </View>
          {saisie === "retour" &&
            (revendeur ? (
              <View style={styles.ligne}>
                <Text style={styles.nom}>{revendeur.nom}</Text>
                <Pressable accessibilityRole="button" onPress={() => setRevendeur(null)}>
                  <Text style={styles.lien}>{t("nouveauRevendeur.changerZone")}</Text>
                </Pressable>
              </View>
            ) : (
              <>
                <Champ libelle={t("stock.revendeur")} value={recherche} onChangeText={setRecherche} />
                {revendeurs.map((r) => (
                  <Pressable key={r.id} accessibilityRole="button" onPress={() => setRevendeur(r)} style={styles.choix}>
                    <Text style={styles.nom}>{r.nom}</Text>
                  </Pressable>
                ))}
              </>
            ))}
          <Champ libelle={saisie === "perte" ? t("stock.motifPerte") : t("stock.motifRetour")} value={motif} onChangeText={setMotif} multiline />
          {photo && <Image source={{ uri: `data:image/jpeg;base64,${photo}` }} style={styles.photo} />}
          <Bouton
            titre={photo ? t("visite.refaire") : t("stock.photo")}
            variante="secondaire"
            onPress={() => void prendrePhoto().then((p) => p && setPhoto(p)).catch(() => setErreur(t("visite.photoRefusee")))}
          />
          {erreur && <Message ton="erreur">{erreur}</Message>}
          <Bouton titre={t("stock.enregistrer")} onPress={() => void valider()} enCours={enCours} />
          <Bouton titre={t("tournee.annuler")} variante="secondaire" onPress={fermer} />
        </Carte>
      )}

      <Carte>
        <Texte>{t("stock.historique")}</Texte>
        {vente.mouvements.length === 0 ? (
          <Texte doux petit>
            {t("stock.aucunMouvement")}
          </Texte>
        ) : (
          vente.mouvements.slice(0, 30).map((m) => (
            <View key={m.id} style={styles.mouvement}>
              <View style={styles.flex}>
                <Text style={styles.libelle}>
                  {t(`stock.types.${m.type}`, { defaultValue: m.type })} · {m.produit_nom}
                </Text>
                <Texte doux petit>
                  {[`${formatDate(m.effectue_le)} ${formatHeure(m.effectue_le)}`, m.autre, m.commande_numero, m.motif, m.local ? t("revendeurs.enAttente") : null].filter(Boolean).join(" · ")}
                </Texte>
              </View>
              <Text style={[styles.libelle, m.quantite < 0 ? styles.negatif : styles.positif]}>
                {m.quantite > 0 ? "+" : "−"}
                {nombre(Math.abs(m.quantite))}
              </Text>
            </View>
          ))
        )}
      </Carte>
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  produit: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: couleurs.bordure, gap: 2 },
  ligne: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  nom: { fontSize: 17, fontWeight: "700", color: couleurs.texte, flexShrink: 1 },
  quantite: { fontSize: 17, fontWeight: "700", color: couleurs.texte },
  negatif: { color: couleurs.erreur },
  positif: { color: couleurs.succes },
  actions: { flexDirection: "row", gap: 8 },
  flex: { flex: 1 },
  lien: { fontSize: 15, fontWeight: "700", color: couleurs.marque },
  choix: { paddingVertical: 8, borderTopWidth: 1, borderTopColor: couleurs.bordure },
  photo: { width: "100%", height: 180, borderRadius: 12 },
  mouvement: { flexDirection: "row", gap: 10, paddingVertical: 5 },
  libelle: { fontSize: 15, fontWeight: "600", color: couleurs.texte },
});
