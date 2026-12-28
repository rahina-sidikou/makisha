import { useAuth } from "@/lib/auth";
import { useSynchro } from "@/lib/synchro";
import { Bouton, Carte, Ecran, Message, Texte, Titre } from "@/ui";
import { router } from "expo-router";
import { useTranslation } from "react-i18next";

/** Accueil — Ma journée (cahier, 5.2). Les actions de la journée arrivent à l'étape suivante. */
export default function Journee() {
  const { t } = useTranslation();
  const { profil } = useAuth();
  const { compteurs } = useSynchro();
  const aEnvoyer = compteurs.enAttente + compteurs.erreurs;
  // Dates en français : le haoussa et le zarma n'ont pas de format de date dans le téléphone.
  const jour = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <Ecran>
      <Titre>{t("journee.bonjour", { nom: profil?.nom_complet.split(" ")[0] ?? "" })}</Titre>
      <Texte doux>{jour}</Texte>
      <Carte>
        <Texte>{t("journee.bientot")}</Texte>
      </Carte>
      <Message ton={aEnvoyer > 0 ? (compteurs.erreurs > 0 ? "erreur" : "attention") : "succes"}>
        {t("journee.enAttente", { nombre: aEnvoyer })}
      </Message>
      {aEnvoyer > 0 && <Bouton titre={t("journee.voirEnvoi")} variante="secondaire" onPress={() => router.navigate("/synchronisation")} />}
    </Ecran>
  );
}
