import { useAuth } from "@/lib/auth";
import { Bouton, Champ, Ecran, Message, Texte, Titre } from "@/ui";
import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

/** Choisir son mot de passe : obligatoire après un mot de passe provisoire (cahier, 2.2). */
export default function MotDePasse() {
  const { t } = useTranslation();
  const { profil, changerMotDePasse } = useAuth();
  const [nouveau, setNouveau] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const provisoire = Boolean(profil?.mot_de_passe_provisoire);

  const valider = async () => {
    setErreur(null);
    if (nouveau.length < 8) return setErreur(t("motDePasse.trop_court"));
    if (nouveau !== confirmation) return setErreur(t("motDePasse.differents"));
    setEnCours(true);
    const resultat = await changerMotDePasse(nouveau);
    setEnCours(false);
    if (resultat) return setErreur(t(resultat === "reseau" ? "motDePasse.reseau" : "motDePasse.echec"));
    setFait(true);
    // Après un mot de passe provisoire, l'application s'ouvre sur « Ma journée ».
    if (provisoire) router.replace("/");
    else if (router.canGoBack()) router.back();
  };

  return (
    <Ecran>
      <Titre>{t("motDePasse.titre")}</Titre>
      {provisoire && <Texte doux>{t("motDePasse.intro")}</Texte>}
      <Champ libelle={t("motDePasse.nouveau")} value={nouveau} onChangeText={setNouveau} secureTextEntry autoCapitalize="none" />
      <Champ libelle={t("motDePasse.confirmation")} value={confirmation} onChangeText={setConfirmation} secureTextEntry autoCapitalize="none" />
      {erreur && <Message ton="erreur">{erreur}</Message>}
      {fait && <Message ton="succes">{t("motDePasse.fait")}</Message>}
      <Bouton titre={t("motDePasse.bouton")} onPress={() => void valider()} enCours={enCours} desactive={nouveau === "" || confirmation === ""} />
    </Ecran>
  );
}
