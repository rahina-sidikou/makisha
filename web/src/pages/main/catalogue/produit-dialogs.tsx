import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { useTranslations } from "@/i18n";
import {
  changerActifProduit,
  corbeilleProduit,
  type Categorie,
  type Echec,
  type Produit,
} from "@/lib/catalogue";
import { CategoriesDialog } from "./categories-dialog";
import type { ProduitAction } from "./data";
import { ImportDialog } from "./import-dialog";
import { ProduitFormDialog } from "./produit-form-dialog";

interface ProduitDialogsProps {
  action: ProduitAction | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  produits: Produit[];
  categories: Categorie[];
  onChanged: () => void;
}

const CONFIRMATIONS = ["activer", "desactiver", "corbeille", "restaurer"] as const;
type Confirmation = (typeof CONFIRMATIONS)[number];

/** Toutes les fenêtres d'action sur les produits, pilotées par une seule action. */
export function ProduitDialogs({ action, open, onOpenChange, produits, categories, onChanged }: ProduitDialogsProps) {
  const t = useTranslations("catalogue.confirmations");
  const tRoot = useTranslations("catalogue");
  const type = action?.type;
  const produit = action && "produit" in action ? action.produit : null;
  const confirmation = CONFIRMATIONS.find((c) => c === type) as Confirmation | undefined;

  const message = (echec: Echec | null) => {
    if (!echec) {
      onChanged();
      return null;
    }
    return echec.cle === "regle" ? echec.message : tRoot(`echecs.${echec.cle}`);
  };

  const executer = async () => {
    if (!produit || !confirmation) return null;
    switch (confirmation) {
      case "activer":
        return message(await changerActifProduit(produit.id, true));
      case "desactiver":
        return message(await changerActifProduit(produit.id, false));
      case "corbeille":
        return message(await corbeilleProduit(produit.id, true));
      case "restaurer":
        return message(await corbeilleProduit(produit.id, false));
    }
  };

  return (
    <>
      <ProduitFormDialog
        open={open && (type === "create" || type === "edit")}
        onOpenChange={onOpenChange}
        produit={type === "edit" ? produit : null}
        categories={categories}
        onSaved={onChanged}
      />
      <CategoriesDialog
        open={open && type === "categories"}
        onOpenChange={onOpenChange}
        categories={categories}
        produits={produits}
        onChanged={onChanged}
      />
      <ImportDialog
        open={open && type === "import"}
        onOpenChange={onOpenChange}
        produits={produits}
        categories={categories}
        onDone={onChanged}
      />
      <ConfirmDialog
        open={open && confirmation !== undefined}
        onOpenChange={onOpenChange}
        title={confirmation && produit ? t(`${confirmation}.title`, { nom: produit.nom }) : ""}
        description={confirmation ? t(`${confirmation}.description`) : ""}
        confirmLabel={confirmation ? t(`${confirmation}.confirm`) : ""}
        destructive={confirmation === "desactiver" || confirmation === "corbeille"}
        onConfirm={executer}
      />
    </>
  );
}
