import { useAuth } from "@/lib/auth";
import { Bouton, Ecran, Message, Titre } from "@/ui";
import { useTranslation } from "react-i18next";

/** Compte désactivé par le siège : l'application se verrouille (cahier, 2.2). */
export default function Verrou() {
  const { t } = useTranslation();
  const { seDeconnecter } = useAuth();
  return (
    <Ecran>
      <Titre>{t("verrou.titre")}</Titre>
      <Message ton="erreur">{t("verrou.texte")}</Message>
      <Bouton titre={t("verrou.bouton")} onPress={() => void seDeconnecter()} />
    </Ecran>
  );
}
