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
import { Input } from "@/components/ui/input";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon, PlusIcon } from "@/icons";
import { enregistrerCategorie, type Categorie, type Echec, type Produit } from "@/lib/catalogue";
import { formatNombre } from "@/utils/format";
import { useState } from "react";

interface CategoriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: Categorie[];
  produits: Produit[];
  onChanged: () => void;
}

/** Les catégories du catalogue : on les renomme, on en ajoute. */
export function CategoriesDialog({ open, onOpenChange, ...rest }: CategoriesDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        {open && <Categories onClose={() => onOpenChange(false)} {...rest} />}
      </DialogContent>
    </Dialog>
  );
}

function Categories({
  categories,
  produits,
  onChanged,
  onClose,
}: Omit<CategoriesDialogProps, "open" | "onOpenChange"> & { onClose: () => void }) {
  const t = useTranslations("catalogue.categories");
  const tRoot = useTranslations("catalogue");
  const [noms, setNoms] = useState<Record<string, string>>(() =>
    Object.fromEntries(categories.map((c) => [c.id, c.nom])),
  );
  const [nouvelle, setNouvelle] = useState("");
  const [echec, setEchec] = useState<Echec | null>(null);
  const [enCours, setEnCours] = useState(false);

  const nombre = (id: string) => produits.filter((p) => p.categorie_id === id && p.deleted_at === null).length;

  const enregistrer = async (nom: string, id?: string) => {
    if (nom.trim().length < 2) return;
    setEnCours(true);
    setEchec(null);
    const result = await enregistrerCategorie(nom.trim(), id);
    setEnCours(false);
    if (result) {
      setEchec(result);
      return;
    }
    if (!id) setNouvelle("");
    onChanged();
  };

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{t("title")}</DialogTitle>
        <DialogDescription>{t("description")}</DialogDescription>
      </DialogHeader>

      <ul className="grid gap-3">
        {categories.map((categorie) => (
          <li key={categorie.id} className="flex items-center gap-3">
            <Input
              value={noms[categorie.id] ?? categorie.nom}
              onChange={(event) => setNoms((actuels) => ({ ...actuels, [categorie.id]: event.target.value }))}
              aria-label={t("renommer", { nom: categorie.nom })}
            />
            <span className="w-24 shrink-0 text-xs text-gray-500 dark:text-gray-400">
              {t("produits", { count: nombre(categorie.id), nombre: formatNombre(nombre(categorie.id)) })}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={enCours || (noms[categorie.id] ?? categorie.nom).trim() === categorie.nom}
              onClick={() => void enregistrer(noms[categorie.id] ?? categorie.nom, categorie.id)}
            >
              {t("enregistrer")}
            </Button>
          </li>
        ))}
      </ul>

      <form
        className="flex items-center gap-3 border-t border-gray-200 pt-4 dark:border-gray-800"
        onSubmit={(event) => {
          event.preventDefault();
          void enregistrer(nouvelle);
        }}
      >
        <Input
          value={nouvelle}
          onChange={(event) => setNouvelle(event.target.value)}
          placeholder={t("nouvellePlaceholder")}
          aria-label={t("nouvelle")}
        />
        <Button type="submit" size="sm" disabled={enCours || nouvelle.trim().length < 2}>
          <PlusIcon />
          {t("ajouter")}
        </Button>
      </form>

      {echec && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`)}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button type="button" onClick={onClose}>
          {t("termine")}
        </Button>
      </DialogFooter>
    </div>
  );
}
