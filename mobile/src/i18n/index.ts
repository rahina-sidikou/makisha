import i18n from "i18next";
import ICU from "i18next-icu";
import { initReactI18next } from "react-i18next";
import dje from "./messages/dje.json";
import fr from "./messages/fr.json";
import ha from "./messages/ha.json";

export const LANGUES = ["fr", "ha", "dje"] as const;
export type Langue = (typeof LANGUES)[number];
export const estLangue = (v: unknown): v is Langue => typeof v === "string" && (LANGUES as readonly string[]).includes(v);

// Haoussa et zarma : les textes encore absents s'affichent en français.
void i18n
  .use(ICU)
  .use(initReactI18next)
  .init({
    resources: { fr: { translation: fr }, ha: { translation: ha }, dje: { translation: dje } },
    lng: "fr",
    fallbackLng: "fr",
    interpolation: { escapeValue: false },
    returnNull: false,
  });

export default i18n;
