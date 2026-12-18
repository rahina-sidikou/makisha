import { COULEURS } from "@/components/shared/carte/couches";
import { useTranslations } from "@/i18n";
import { COULEUR_ETAT, COULEUR_FRAICHEUR, ETATS, FRAICHEURS } from "./data";

function Repere({ couleur, label, carre = false }: { couleur: string; label: string; carre?: boolean }) {
  return (
    <li className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span
        className={carre ? "size-2.5 shrink-0 rounded-[3px]" : "size-2.5 shrink-0 rounded-full"}
        style={{ background: couleur }}
      />
      {label}
    </li>
  );
}

/** Ce que veulent dire les couleurs : une ligne sous la carte, qui ne cache rien. */
export function Legende() {
  const t = useTranslations("carte.legende");

  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 border-t border-gray-200 bg-white px-4 py-2 text-xs text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
      <ul className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <li className="font-medium text-gray-800 dark:text-white/90">{t("commerciaux")}</li>
        {FRAICHEURS.map((fraicheur) => (
          <Repere key={fraicheur} couleur={COULEUR_FRAICHEUR[fraicheur]} label={t(`fraicheur.${fraicheur}`)} />
        ))}
      </ul>
      <ul className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <li className="font-medium text-gray-800 dark:text-white/90">{t("pointsDeVente")}</li>
        {ETATS.map((etat) => (
          <Repere key={etat} couleur={COULEUR_ETAT[etat]} label={t(`etats.${etat}`)} />
        ))}
        <Repere couleur={COULEURS.entrepot} label={t("entrepot")} carre />
        <li className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span className="relative size-2.5 shrink-0 rounded-full" style={{ background: COULEURS.normal }}>
            <span
              className="absolute -end-1 -top-1 size-1.5 rounded-full ring-1 ring-white dark:ring-gray-900"
              style={{ background: COULEURS.recente }}
            />
          </span>
          {t("visite")}
        </li>
      </ul>
    </div>
  );
}
