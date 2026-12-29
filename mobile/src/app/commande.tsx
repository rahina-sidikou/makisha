import { useAuth } from "@/lib/auth";
import { bonDeCommande, devis, facture, partagerPdf, recu } from "@/lib/documents";
import { formatMontant } from "@/lib/format";
import { useSynchro } from "@/lib/synchro";
import { useTerrain } from "@/lib/use-terrain";
import { useVente } from "@/lib/use-vente";
import { creditPossible, enregistrerVente, tarifer, type CommandeDetail, type Encaissement, type TypeVente } from "@/lib/vente";
import { Bouton, Carte, Champ, Choix, Ecran, Message, Texte, Titre } from "@/ui";
import { Quantite } from "@/ui/quantite";
import { PAIEMENT_VIDE, paiementComplet, SaisiePaiement, type PaiementEnSaisie } from "@/ui/saisie-paiement";
import { REMISE_VIDE, remiseComplete, SaisieRemise } from "@/ui/saisie-remise";
import { couleurs } from "@/ui/theme";
import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";

const sansAccents = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/**
 * Commande (cahier, 3.5, 3.6 et 5.2) : catalogue, quantités par + et −,
 * prix et promotions appliqués tout seuls ; prévente ou vente directe,
 * comptant ou crédit selon la règle du crédit ; numéro donné sur place.
 */
export default function CommandeEcran() {
  const { t, i18n } = useTranslation();
  const { profil } = useAuth();
  const { signaler } = useSynchro();
  const terrain = useTerrain();
  const vente = useVente();
  const params = useLocalSearchParams<{ revendeur: string; visite?: string }>();
  const [quantites, setQuantites] = useState<Record<string, number>>({});
  const [recherche, setRecherche] = useState("");
  const [etape, setEtape] = useState<"produits" | "valider">("produits");
  const [type, setType] = useState<TypeVente>("prevente");
  const [devisSeul, setDevisSeul] = useState(false);
  const [reglement, setReglement] = useState<"comptant" | "credit" | null>(null);
  const [paiement, setPaiement] = useState<PaiementEnSaisie>(PAIEMENT_VIDE);
  const [remise, setRemise] = useState(REMISE_VIDE);
  const [notes, setNotes] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const [fait, setFait] = useState<{ commande: CommandeDetail; encaissement: Encaissement | null; signature: string | null } | null>(null);

  if (!terrain || !vente || !profil) return <ActivityIndicator style={{ marginTop: 80 }} />;
  const r = terrain.portefeuille.find((x) => x.id === params.revendeur);
  const retour = () => (router.canGoBack() ? router.back() : router.replace("/"));
  if (!r) return <Ecran><Bouton titre={t("commande.retour")} variante="secondaire" onPress={retour} /></Ecran>;

  const { catalogue, stock, modes, entreprise } = vente;
  const lignes = Object.entries(quantites)
    .filter(([, q]) => q > 0)
    .map(([produit_id, quantite]) => ({ produit_id, quantite, tarif: tarifer(catalogue, terrain.zones, produit_id, r, quantite) }));
  const total = lignes.reduce((s, l) => s + l.tarif.montant, 0);
  const credit = creditPossible(r, total);
  const modeReglement = credit.possible ? reglement : "comptant";
  const nomProduit = (p: (typeof catalogue.produits)[number]) => p.traductions[i18n.language] || p.nom;

  // Vente directe : ce que le commercial n'a pas dans son stock embarqué (permis, mais signalé au siège).
  const manquants =
    type === "vente_directe"
      ? lignes.filter((l) => {
          const dispo = stock.filter((s) => s.produit_id === l.produit_id).reduce((s, x) => s + x.quantite, 0);
          return dispo < l.quantite + l.tarif.quantite_gratuite;
        })
      : [];

  if (fait) {
    const { commande, encaissement, signature } = fait;
    return (
      <Ecran>
        <Titre>{commande.statut === "devis" ? t("commande.devisFait") : t("commande.fait")}</Titre>
        <Message ton="succes">{t("commande.faitTexte", { numero: commande.numero, total: formatMontant(commande.montant_total) })}</Message>
        <Texte doux petit>
          {t("commande.prixRecalcules")}
        </Texte>
        <Bouton
          titre={commande.statut === "devis" ? t("commande.pdfDevis") : t("commande.pdfFacture")}
          variante="secondaire"
          onPress={() => void partagerPdf(commande.statut === "devis" ? devis(entreprise, commande) : facture(entreprise, commande), commande.numero)}
        />
        {commande.type === "vente_directe" && commande.statut !== "devis" && (
          <Bouton titre={t("commande.pdfBon")} variante="secondaire" onPress={() => void partagerPdf(bonDeCommande(entreprise, commande, signature), commande.numero)} />
        )}
        {encaissement && <Bouton titre={t("commande.pdfRecu")} variante="secondaire" onPress={() => void partagerPdf(recu(entreprise, encaissement), encaissement.numero)} />}
        <Bouton titre={t("commande.terminer")} onPress={retour} />
      </Ecran>
    );
  }

  const valider = async () => {
    setErreur(null);
    if (!devisSeul && modeReglement === null) return setErreur(t("commande.manqueReglement"));
    if (!devisSeul && modeReglement === "comptant" && !paiementComplet(paiement)) return setErreur(t("commande.manquePaiement"));
    if (!devisSeul && type === "vente_directe" && !remiseComplete(remise)) return setErreur(t("commande.manqueRemise"));
    setEnCours(true);
    const resultat = await enregistrerVente(profil, {
      revendeur: r,
      visiteId: params.visite ?? null,
      type,
      devis: devisSeul,
      lignes: lignes.map(({ produit_id, quantite }) => ({ produit_id, quantite })),
      notes,
      paiement: !devisSeul && modeReglement === "comptant" && paiementComplet(paiement) ? paiement : null,
      remise: !devisSeul && type === "vente_directe" ? remise : null,
    });
    setEnCours(false);
    signaler();
    setFait({ ...resultat, signature: remise.signaturePng });
  };

  if (etape === "valider") {
    return (
      <Ecran>
        <Pressable accessibilityRole="button" onPress={() => setEtape("produits")}>
          <Text style={styles.retour}>‹ {t("commande.modifier")}</Text>
        </Pressable>
        <Titre>{r.nom}</Titre>
        <Carte>
          {lignes.map((l) => {
            const p = catalogue.produits.find((x) => x.id === l.produit_id);
            return (
              <View key={l.produit_id} style={styles.recap}>
                <Text style={styles.recapNom}>
                  {l.quantite} × {p ? nomProduit(p) : ""}
                  {l.tarif.quantite_gratuite > 0 ? ` (+${l.tarif.quantite_gratuite} ${t("commande.offerts")})` : ""}
                </Text>
                <Text style={styles.recapMontant}>{formatMontant(l.tarif.montant)}</Text>
              </View>
            );
          })}
          <View style={styles.recap}>
            <Text style={styles.total}>{t("commande.total")}</Text>
            <Text style={styles.total}>{formatMontant(total)}</Text>
          </View>
        </Carte>

        <Choix
          options={[
            { valeur: "commande" as const, libelle: t("commande.commande") },
            { valeur: "devis" as const, libelle: t("commande.devis") },
          ]}
          valeur={devisSeul ? "devis" : "commande"}
          onChange={(v) => setDevisSeul(v === "devis")}
          deuxColonnes
        />

        <Texte>{t("commande.livraison")}</Texte>
        <Choix
          options={[
            { valeur: "prevente" as const, libelle: t("commande.prevente") },
            { valeur: "vente_directe" as const, libelle: t("commande.venteDirecte") },
          ]}
          valeur={type}
          onChange={setType}
          deuxColonnes
        />
        {manquants.length > 0 && <Message ton="attention">{t("commande.stockInsuffisant")}</Message>}

        {!devisSeul && (
          <>
            <Texte>{t("commande.reglement")}</Texte>
            {credit.possible ? (
              <Choix
                options={[
                  { valeur: "comptant" as const, libelle: t("commande.comptant") },
                  { valeur: "credit" as const, libelle: t("commande.credit") },
                ]}
                valeur={reglement}
                onChange={setReglement}
                deuxColonnes
              />
            ) : (
              <Message ton="attention">{t(`commande.creditImpossible.${credit.raison ?? "sans_plafond"}`, { disponible: formatMontant(r.credit_disponible) })}</Message>
            )}
            {modeReglement === "credit" && (
              <Texte doux petit>
                {t("commande.creditTexte", { disponible: formatMontant(r.credit_disponible) })}
              </Texte>
            )}
            {modeReglement === "comptant" && (
              <Carte>
                <Texte>{t("commande.encaisse", { total: formatMontant(total) })}</Texte>
                <SaisiePaiement modes={modes} valeur={paiement} onChange={setPaiement} />
              </Carte>
            )}
            {type === "vente_directe" && (
              <Carte>
                <SaisieRemise valeur={remise} onChange={setRemise} />
              </Carte>
            )}
          </>
        )}

        <Champ libelle={t("commande.notes")} value={notes} onChangeText={setNotes} multiline />
        {erreur && <Message ton="erreur">{erreur}</Message>}
        <Bouton titre={devisSeul ? t("commande.validerDevis") : t("commande.valider")} onPress={() => void valider()} enCours={enCours} />
      </Ecran>
    );
  }

  const cle = sansAccents(recherche.trim());
  const produits = catalogue.produits.filter((p) => !cle || sansAccents(`${p.nom} ${p.code} ${Object.values(p.traductions).join(" ")}`).includes(cle));

  return (
    <Ecran>
      <Pressable accessibilityRole="button" onPress={retour}>
        <Text style={styles.retour}>‹ {t("commande.retour")}</Text>
      </Pressable>
      <Titre>{t("commande.titre", { nom: r.nom })}</Titre>
      {r.statut === "suspendu" ? (
        <Message ton="erreur">{t("fiche.suspendu")}</Message>
      ) : (
        <>
          <Texte doux petit>
            {r.plafond_credit > 0 ? t("commande.creditDisponible", { montant: formatMontant(r.credit_disponible) }) : t("fiche.comptant")}
          </Texte>
          {catalogue.produits.length === 0 && <Message ton="attention">{t("commande.catalogueVide")}</Message>}
          <Champ libelle={t("commande.recherche")} value={recherche} onChangeText={setRecherche} />
          {produits.map((p) => {
            const q = quantites[p.id] ?? 0;
            const tarif = tarifer(catalogue, terrain.zones, p.id, r, Math.max(q, 1));
            return (
              <Carte key={p.id}>
                <View style={styles.produit}>
                  {p.image_url && /^(https?:|data:image\/)/.test(p.image_url) ? (
                    <Image source={{ uri: p.image_url }} style={styles.image} />
                  ) : (
                    <View style={[styles.image, styles.initiale]}>
                      <Text style={styles.initialeTexte}>{p.nom.slice(0, 1)}</Text>
                    </View>
                  )}
                  <View style={styles.flex}>
                    <Text style={styles.nom}>{nomProduit(p)}</Text>
                    <Texte doux petit>
                      {formatMontant(tarif.prix_unitaire)} / {p.unite}
                    </Texte>
                    {tarif.promotion_nom && <Text style={styles.promo}>{tarif.promotion_nom}</Text>}
                  </View>
                </View>
                <View style={styles.bas}>
                  <Quantite valeur={q} onChange={(v) => setQuantites({ ...quantites, [p.id]: v })} />
                  {q > 0 && (
                    <View style={styles.droite}>
                      <Text style={styles.montant}>{formatMontant(tarif.montant)}</Text>
                      {tarif.quantite_gratuite > 0 && <Text style={styles.promo}>+{tarif.quantite_gratuite} {t("commande.offerts")}</Text>}
                    </View>
                  )}
                </View>
              </Carte>
            );
          })}
          <Carte>
            <View style={styles.recap}>
              <Text style={styles.total}>{t("commande.total")}</Text>
              <Text style={styles.total}>{formatMontant(total)}</Text>
            </View>
          </Carte>
          <Bouton titre={t("commande.continuer", { nombre: lignes.length })} onPress={() => setEtape("valider")} desactive={lignes.length === 0} />
        </>
      )}
    </Ecran>
  );
}

const styles = StyleSheet.create({
  retour: { fontSize: 17, fontWeight: "600", color: couleurs.marque, paddingVertical: 4 },
  produit: { flexDirection: "row", gap: 12, alignItems: "center" },
  image: { width: 56, height: 56, borderRadius: 10 },
  initiale: { backgroundColor: couleurs.marqueClair, alignItems: "center", justifyContent: "center" },
  initialeTexte: { fontSize: 24, fontWeight: "700", color: couleurs.marque },
  flex: { flex: 1, gap: 2 },
  nom: { fontSize: 17, fontWeight: "700", color: couleurs.texte },
  promo: { fontSize: 13, fontWeight: "700", color: couleurs.succes },
  bas: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  droite: { alignItems: "flex-end" },
  montant: { fontSize: 17, fontWeight: "700", color: couleurs.texte },
  recap: { flexDirection: "row", justifyContent: "space-between", gap: 8, paddingVertical: 3 },
  recapNom: { fontSize: 15, color: couleurs.texte, flexShrink: 1 },
  recapMontant: { fontSize: 15, fontWeight: "600", color: couleurs.texte },
  total: { fontSize: 19, fontWeight: "800", color: couleurs.texte },
});
