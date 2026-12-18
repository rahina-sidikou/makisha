import { OptionSelect } from "@/components/shared/option-select";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useTranslations } from "@/i18n";
import { FilterIcon } from "@/icons";
import type { Zone } from "@/lib/comptes";
import { FILTRES_VIDES, TOUS, type Couches, type Filtres } from "./data";

const NIVEAUX = ["nouveau", "actif", "premium"] as const;
const STATUTS = ["actif", "inactif", "suspendu"] as const;
const COUCHES = ["commerciaux", "revendeurs", "entrepots"] as const;

interface FiltresCarteProps {
  zones: Zone[];
  commerciaux: { id: string; nom_complet: string }[];
  filtres: Filtres;
  couches: Couches;
  onFiltres: (filtres: Filtres) => void;
  onCouches: (couches: Couches) => void;
}

/** La région en vue directe ; le reste des filtres derrière un seul bouton. */
export function FiltresCarte({
  zones,
  commerciaux,
  filtres,
  couches,
  onFiltres,
  onCouches,
}: FiltresCarteProps) {
  const t = useTranslations("carte.filtres");

  const changer = (cle: keyof Filtres) => (valeur: string) =>
    onFiltres({
      ...filtres,
      [cle]: valeur,
      // Une autre région : le département choisi n'en fait plus partie.
      ...(cle === "region" ? { departement: TOUS } : {}),
    });

  const actifs =
    (["departement", "commercial", "niveau", "statut"] as const).filter((cle) => filtres[cle] !== TOUS)
      .length + COUCHES.filter((couche) => !couches[couche]).length;

  return (
    <div className="flex flex-wrap items-center gap-3">
      <OptionSelect
        value={filtres.region}
        onChange={changer("region")}
        aria-label={t("region")}
        className="w-full sm:w-56"
        options={[
          { value: TOUS, label: t("toutesRegions") },
          ...zones
            .filter((zone) => zone.niveau === "region")
            .map((zone) => ({ value: zone.id, label: zone.nom })),
        ]}
      />

      <Popover>
        <PopoverTrigger render={<Button type="button" variant="outline" />}>
          <FilterIcon />
          {t("plus")}
          {actifs > 0 && (
            <span className="flex size-5 items-center justify-center rounded-full bg-brand-500 text-[11px] font-semibold text-white">
              {actifs}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent align="start" className="grid w-80 gap-4 p-4">
          <OptionSelect
            value={filtres.departement}
            onChange={changer("departement")}
            aria-label={t("departement")}
            options={[
              { value: TOUS, label: t("tousDepartements") },
              ...zones
                .filter(
                  (zone) =>
                    zone.niveau === "departement" &&
                    (filtres.region === TOUS || zone.regionId === filtres.region),
                )
                .map((zone) => ({ value: zone.id, label: zone.nom })),
            ]}
          />
          <OptionSelect
            value={filtres.commercial}
            onChange={changer("commercial")}
            aria-label={t("commercial")}
            options={[
              { value: TOUS, label: t("tousCommerciaux") },
              ...commerciaux.map((c) => ({ value: c.id, label: c.nom_complet })),
            ]}
          />
          <OptionSelect
            value={filtres.niveau}
            onChange={changer("niveau")}
            aria-label={t("niveau")}
            options={[
              { value: TOUS, label: t("tousNiveaux") },
              ...NIVEAUX.map((niveau) => ({ value: niveau, label: t(`niveaux.${niveau}`) })),
            ]}
          />
          <OptionSelect
            value={filtres.statut}
            onChange={changer("statut")}
            aria-label={t("statut")}
            options={[
              { value: TOUS, label: t("tousStatuts") },
              ...STATUTS.map((statut) => ({ value: statut, label: t(`statuts.${statut}`) })),
            ]}
          />

          <div className="grid gap-2 border-t border-gray-200 pt-4 dark:border-gray-800">
            <p className="text-xs font-medium text-gray-500 dark:text-gray-400">{t("afficher")}</p>
            {COUCHES.map((couche) => (
              <label
                key={couche}
                className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-300"
              >
                <Checkbox
                  checked={couches[couche]}
                  onCheckedChange={(checked) => onCouches({ ...couches, [couche]: checked })}
                  aria-label={t(`couches.${couche}`)}
                />
                {t(`couches.${couche}`)}
              </label>
            ))}
          </div>

          {actifs > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                onFiltres({ ...FILTRES_VIDES, region: filtres.region });
                onCouches({ commerciaux: true, revendeurs: true, entrepots: true });
              }}
            >
              {t("effacer")}
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
