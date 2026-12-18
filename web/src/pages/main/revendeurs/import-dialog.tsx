import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { CheckCircleIcon, DownloadIcon, OctagonAlertIcon, UploadIcon } from "@/icons";
import type { Zone } from "@/lib/comptes";
import { importerRevendeurs, type CommercialChoix, type Echec, type Revendeur } from "@/lib/revendeurs";
import { exportCsv } from "@/utils/export-csv";
import { formatNombre } from "@/utils/format";
import { useState, type ChangeEvent } from "react";
import { lireCsv } from "@/utils/import-csv";
import { analyserImport, COLONNES, EXEMPLE, type LigneImport } from "./import";

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  revendeurs: Revendeur[];
  zones: Zone[];
  commerciaux: CommercialChoix[];
  onDone: () => void;
}

/** Reprendre la liste des revendeurs existants depuis un fichier Excel enregistré en CSV. */
export function ImportDialog({ open, onOpenChange, ...rest }: ImportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-2xl">
        {open && <ImportForm onClose={() => onOpenChange(false)} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

type Etape =
  | { nom: "choix" }
  | { nom: "apercu"; fichier: string; lignes: LigneImport[] }
  | { nom: "fini"; importes: number; echec: Echec | null };

function ImportForm({
  revendeurs,
  zones,
  commerciaux,
  onDone,
  onClose,
}: Omit<ImportDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("revendeurs.import");
  const tErreurs = useTranslations("revendeurs.import.erreurs");
  const tTypes = useTranslations("revendeurs.form.types");
  const tLangues = useTranslations("comptes.langues");
  const tRoot = useTranslations("revendeurs");
  const tCommon = useTranslations("common");

  const [etape, setEtape] = useState<Etape>({ nom: "choix" });
  const [avecDoublons, setAvecDoublons] = useState(false);
  const [enCours, setEnCours] = useState(false);

  const telechargerModele = () => exportCsv(t("modeleFichier"), [...COLONNES], [EXEMPLE]);

  const lireFichier = async (event: ChangeEvent<HTMLInputElement>) => {
    const fichier = event.target.files?.[0];
    if (!fichier) return;
    const telephonesConnus = new Map<string, string>();
    for (const r of revendeurs) {
      if (r.deleted_at) continue;
      telephonesConnus.set(r.telephone, r.nom);
      if (r.telephone_2) telephonesConnus.set(r.telephone_2, r.nom);
    }
    const lignes = analyserImport(lireCsv(await fichier.text()), {
      zones,
      commerciaux,
      telephonesConnus,
      t: tErreurs,
      tTypes,
      tLangues,
    });
    setEtape({ nom: "apercu", fichier: fichier.name, lignes });
  };

  if (etape.nom === "fini") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
        </DialogHeader>
        <Alert variant={etape.echec ? "destructive" : "success"}>
          {etape.echec ? <OctagonAlertIcon /> : <CheckCircleIcon />}
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            <p>{t("resultat", { count: etape.importes })}</p>
            {etape.echec && (
              <p>{etape.echec.cle === "regle" ? etape.echec.message : tRoot(`echecs.${etape.echec.cle}`)}</p>
            )}
          </AlertDescription>
        </Alert>
        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {t("termine")}
          </Button>
        </DialogFooter>
      </>
    );
  }

  if (etape.nom === "choix") {
    return (
      <>
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <ol className="grid gap-3 text-sm text-gray-700 dark:text-gray-300">
          <li className="flex flex-wrap items-center justify-between gap-3">
            <span>{t("etape1")}</span>
            <Button type="button" variant="outline" size="sm" onClick={telechargerModele}>
              <DownloadIcon />
              {t("modele")}
            </Button>
          </li>
          <li>{t("etape2")}</li>
          <li className="flex flex-wrap items-center justify-between gap-3">
            <span>{t("etape3")}</span>
            <Button size="sm" nativeButton={false} render={<label />}>
              <UploadIcon />
              {t("choisir")}
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(event) => void lireFichier(event)} />
            </Button>
          </li>
        </ol>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
        </DialogFooter>
      </>
    );
  }

  const valides = etape.lignes.filter((ligne) => ligne.valeurs !== null);
  const enErreur = etape.lignes.filter((ligne) => ligne.valeurs === null);
  const doublons = valides.filter((ligne) => ligne.doublon !== null);
  const aImporter = valides.filter((ligne) => avecDoublons || ligne.doublon === null);
  const problemes = [...enErreur, ...doublons].sort((a, b) => a.numero - b.numero);

  const importer = async () => {
    setEnCours(true);
    const resultat = await importerRevendeurs(
      aImporter.flatMap((ligne) => (ligne.valeurs ? [ligne.valeurs] : [])),
    );
    setEnCours(false);
    if (resultat.importes > 0) onDone();
    setEtape({ nom: "fini", ...resultat });
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>
          {t("resume", {
            fichier: etape.fichier,
            total: etape.lignes.length,
            valides: valides.length - doublons.length,
            erreurs: enErreur.length,
            doublons: doublons.length,
          })}
        </DialogDescription>
      </DialogHeader>

      {etape.lignes.length === 0 ? (
        <Alert variant="warning">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">{t("vide")}</AlertDescription>
        </Alert>
      ) : (
        problemes.length > 0 && (
          <div className="grid gap-2">
            <p className="text-sm font-medium text-gray-800 dark:text-white/90">{t("aRegarder")}</p>
            <ul className="custom-scrollbar max-h-64 divide-y divide-gray-200 overflow-y-auto rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
              {problemes.map((ligne) => (
                <li key={ligne.numero} className="grid gap-0.5 px-4 py-2.5 text-sm">
                  <span className="font-medium text-gray-800 dark:text-white/90">
                    {t("ligneNom", { numero: ligne.numero, nom: ligne.nom })}
                  </span>
                  {ligne.erreurs.map((erreur) => (
                    <span key={erreur} className="text-red-600 dark:text-red-400">
                      {erreur}
                    </span>
                  ))}
                  {ligne.valeurs && ligne.doublon && (
                    <span className="text-amber-600 dark:text-orange-400">
                      {t("doublon", { nom: ligne.doublon })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )
      )}

      {doublons.length > 0 && (
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
          <Checkbox
            checked={avecDoublons}
            onCheckedChange={(checked) => setAvecDoublons(checked)}
            aria-label={t("avecDoublons")}
          />
          {t("avecDoublons")}
        </label>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => setEtape({ nom: "choix" })} disabled={enCours}>
          {t("autreFichier")}
        </Button>
        <Button type="button" onClick={() => void importer()} disabled={enCours || aImporter.length === 0}>
          {t("importer", { count: aImporter.length, nombre: formatNombre(aImporter.length) })}
        </Button>
      </DialogFooter>
    </>
  );
}
