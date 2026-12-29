import { LoadFailure } from "@/components/shared/load-failure";
import { LogoIcon } from "@/components/shared/logo";
import { PageBreadcrumb } from "@/components/shared/page-breadcrumb";
import { PageMeta } from "@/components/shared/page-meta";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { paths } from "@/config/paths";
import { useRemoteData } from "@/hooks/use-remote-data";
import { useTranslations } from "@/i18n";
import { CheckCircleIcon, OctagonAlertIcon, UploadIcon } from "@/icons";
import { chargerReglages, enregistrerReglages, lireLogo, type CleNombre, type CleTexte, type Reglages } from "@/lib/administration";
import { useRef, useState } from "react";
import { Link } from "react-router";
import { Branchements } from "./branchements";

/** Réglages (cahier, 4.14) : délais et distances des contrôles, rythme des relances, entreprise. */
export default function ReglagesPage() {
  const t = useTranslations("administration.reglages");
  const tPages = useTranslations("pages");
  const tCommon = useTranslations("common");
  const { data, failed, loading, reload } = useRemoteData(chargerReglages, null);

  return (
    <>
      <PageMeta title={t("title")} description={tPages("reglages")} />
      <PageBreadcrumb pageTitle={t("title")} />
      {loading ? (
        <div aria-busy="true">
          <Skeleton className="h-96 rounded-xl bg-gray-200 dark:bg-gray-800" />
          <span className="sr-only">{tCommon("loading")}</span>
        </div>
      ) : failed || !data ? (
        <LoadFailure onRetry={reload} />
      ) : (
        <div className="grid grid-cols-1 gap-6">
          <Formulaire initial={data} onSaved={reload} />
          <Branchements />
        </div>
      )}
    </>
  );
}

const NOMBRES: { cle: CleNombre; unite: "jours" | "minutes" | "metres" }[] = [
  { cle: "revendeur_inactif_jours", unite: "jours" },
  { cle: "peremption_alerte_jours", unite: "jours" },
  { cle: "gps_intervalle_minutes", unite: "minutes" },
  { cle: "visite_distance_max_m", unite: "metres" },
];
const RELANCES: { cle: CleNombre; unite: "jours" }[] = [
  { cle: "relance_jours_avant", unite: "jours" },
  { cle: "relance_intervalle_jours", unite: "jours" },
];
const ENTREPRISE: CleTexte[] = ["entreprise_nom", "entreprise_adresse", "entreprise_telephone", "entreprise_identifiant"];

function Formulaire({ initial, onSaved }: { initial: Reglages; onSaved: () => void }) {
  const t = useTranslations("administration.reglages");
  const [valeurs, setValeurs] = useState(initial);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const fichier = useRef<HTMLInputElement>(null);
  const modifie = JSON.stringify(valeurs) !== JSON.stringify(initial);

  const changer = <K extends keyof Reglages>(cle: K, valeur: Reglages[K]) => {
    setFait(false);
    setValeurs({ ...valeurs, [cle]: valeur });
  };

  const enregistrer = async () => {
    setEnCours(true);
    setErreur(null);
    const resultat = await enregistrerReglages(initial, valeurs);
    setEnCours(false);
    if (resultat) {
      setErreur(`${t(`champs.${resultat.cle}`)} : ${resultat.echec.cle === "regle" ? resultat.echec.message : t("refuse")}`);
      return;
    }
    setFait(true);
    onSaved();
  };

  const champNombre = ({ cle, unite }: { cle: CleNombre; unite: string }) => (
    <Field key={cle}>
      <FieldLabel className="mb-1.5 block">{t(`champs.${cle}`)}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input type="number" inputMode="numeric" className="w-32" value={valeurs[cle]} onChange={(e) => changer(cle, Math.round(Number(e.target.value) || 0))} />
        <span className="text-sm text-gray-500 dark:text-gray-400">{t(`unites.${unite}`)}</span>
      </div>
      <p className="mt-1.5 text-xs text-gray-500 dark:text-gray-400">{t(`aides.${cle}`)}</p>
    </Field>
  );

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Card className="gap-5">
        <CardTitle className="mb-0">{t("terrain")}</CardTitle>
        {NOMBRES.map(champNombre)}
      </Card>

      <div className="grid gap-6 self-start">
        <Card className="gap-5">
          <CardTitle className="mb-0">{t("relances")}</CardTitle>
          {RELANCES.map(champNombre)}
          <Link to={paths.relances} className="text-sm text-brand-500 hover:text-brand-600">
            {t("modeles")}
          </Link>
        </Card>

        <Card className="gap-5">
          <CardTitle className="mb-0">{t("entreprise")}</CardTitle>
          <div className="flex items-center gap-4">
            <span className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-gray-200 bg-white dark:border-gray-800">
              {valeurs.entreprise_logo ? <img src={valeurs.entreprise_logo} alt={t("logo")} className="max-h-full max-w-full object-contain" /> : <LogoIcon className="size-12" />}
            </span>
            <div className="grid gap-2">
              <p className="text-sm text-gray-600 dark:text-gray-400">{t("logoAide")}</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => fichier.current?.click()}>
                  <UploadIcon />
                  {t("choisirLogo")}
                </Button>
                {valeurs.entreprise_logo && (
                  <Button type="button" variant="ghost" size="sm" onClick={() => changer("entreprise_logo", "")}>
                    {t("retirerLogo")}
                  </Button>
                )}
              </div>
              <input
                ref={fichier}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const choisi = e.target.files?.[0];
                  e.target.value = "";
                  if (choisi) void lireLogo(choisi).then((logo) => changer("entreprise_logo", logo), () => setErreur(t("logoIllisible")));
                }}
              />
            </div>
          </div>
          {ENTREPRISE.map((cle) => (
            <Field key={cle}>
              <FieldLabel className="mb-1.5 block">{t(`champs.${cle}`)}</FieldLabel>
              <Input value={valeurs[cle]} onChange={(e) => changer(cle, e.target.value)} />
            </Field>
          ))}
          <p className="text-xs text-gray-500 dark:text-gray-400">{t("entrepriseAide")}</p>
        </Card>
      </div>

      <div className="flex flex-col gap-3 xl:col-span-2">
        {erreur && (
          <Alert variant="destructive">
            <OctagonAlertIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">{erreur}</AlertDescription>
          </Alert>
        )}
        {fait && !modifie && (
          <Alert variant="success">
            <CheckCircleIcon />
            <AlertDescription className="text-gray-700 dark:text-gray-300">{t("enregistre")}</AlertDescription>
          </Alert>
        )}
        <div className="flex justify-end gap-3">
          <Button type="button" variant="outline" disabled={!modifie || enCours} onClick={() => setValeurs(initial)}>
            {t("annuler")}
          </Button>
          <Button type="button" disabled={!modifie || enCours} onClick={() => void enregistrer()}>
            {t("enregistrer")}
          </Button>
        </div>
      </div>
    </div>
  );
}
