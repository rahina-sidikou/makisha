import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import { importerProduits, type Categorie, type Echec, type Produit } from "@/lib/catalogue";
import { exportCsv } from "@/utils/export-csv";
import { formatNombre } from "@/utils/format";
import { lireCsv } from "@/utils/import-csv";
import { useState, type ChangeEvent } from "react";
import { analyserImport, COLONNES, EXEMPLE, type LigneImport } from "./import";

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  produits: Produit[];
  categories: Categorie[];
  onDone: () => void;
}

/** Reprendre un catalogue existant depuis un fichier Excel enregistré en CSV. */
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
  produits,
  categories,
  onDone,
  onClose,
}: Omit<ImportDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("catalogue.import");
  const tErreurs = useTranslations("catalogue.import.erreurs");
  const tRoot = useTranslations("catalogue");
  const tCommon = useTranslations("common");
  const [etape, setEtape] = useState<Etape>({ nom: "choix" });
  const [enCours, setEnCours] = useState(false);

  const lireFichier = async (event: ChangeEvent<HTMLInputElement>) => {
    const fichier = event.target.files?.[0];
    if (!fichier) return;
    const codes = new Set(produits.map((p) => p.code));
    setEtape({ nom: "apercu", fichier: fichier.name, lignes: analyserImport(lireCsv(await fichier.text()), codes, tErreurs) });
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
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => exportCsv(t("modeleFichier"), [...COLONNES], [EXEMPLE])}
            >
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

  const valides = etape.lignes.flatMap((ligne) => (ligne.valeurs ? [ligne.valeurs] : []));
  const enErreur = etape.lignes.filter((ligne) => ligne.valeurs === null);

  const importer = async () => {
    setEnCours(true);
    const resultat = await importerProduits(valides, categories);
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
            valides: valides.length,
            erreurs: enErreur.length,
          })}
        </DialogDescription>
      </DialogHeader>

      {enErreur.length > 0 && (
        <div className="grid gap-2">
          <p className="text-sm font-medium text-gray-800 dark:text-white/90">{t("aRegarder")}</p>
          <ul className="custom-scrollbar max-h-64 divide-y divide-gray-200 overflow-y-auto rounded-xl border border-gray-200 dark:divide-gray-800 dark:border-gray-800">
            {enErreur.map((ligne) => (
              <li key={ligne.numero} className="grid gap-0.5 px-4 py-2.5 text-sm">
                <span className="font-medium text-gray-800 dark:text-white/90">
                  {t("ligneNom", { numero: ligne.numero, nom: ligne.nom })}
                </span>
                {ligne.erreurs.map((erreur) => (
                  <span key={erreur} className="text-red-600 dark:text-red-400">
                    {erreur}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={() => setEtape({ nom: "choix" })} disabled={enCours}>
          {t("autreFichier")}
        </Button>
        <Button type="button" onClick={() => void importer()} disabled={enCours || valides.length === 0}>
          {t("importer", { count: valides.length, nombre: formatNombre(valides.length) })}
        </Button>
      </DialogFooter>
    </>
  );
}
