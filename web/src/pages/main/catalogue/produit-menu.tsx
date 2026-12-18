import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { paths } from "@/config/paths";
import { useTranslations } from "@/i18n";
import {
  CheckCircleIcon,
  LockIcon,
  PencilIcon,
  RegenerateIcon,
  TagIcon,
  TrashBinIcon,
  VerticalDotsIcon,
} from "@/icons";
import type { Produit } from "@/lib/catalogue";
import { Link } from "react-router";
import type { ProduitActionType } from "./data";

interface ProduitMenuProps {
  produit: Produit;
  isAdmin: boolean;
  showView?: boolean;
  onAction: (type: ProduitActionType) => void;
}

/** Menu « ⋮ » d'un produit. */
export function ProduitMenu({ produit, isAdmin, showView = true, onAction }: ProduitMenuProps) {
  const t = useTranslations("catalogue.actions");
  const archive = produit.deleted_at !== null;
  if (archive && !isAdmin) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={t("menu", { nom: produit.nom })} />}>
        <VerticalDotsIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {archive ? (
          <DropdownMenuItem onClick={() => onAction("restaurer")}>
            <RegenerateIcon />
            {t("restaurer")}
          </DropdownMenuItem>
        ) : (
          <>
            {showView && (
              <DropdownMenuItem render={<Link to={`${paths.catalogue}/${produit.id}`} />}>
                <TagIcon />
                {t("voir")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => onAction("edit")}>
              <PencilIcon />
              {t("modifier")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {produit.actif ? (
              <DropdownMenuItem onClick={() => onAction("desactiver")}>
                <LockIcon />
                {t("desactiver")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => onAction("activer")}>
                <CheckCircleIcon />
                {t("activer")}
              </DropdownMenuItem>
            )}
            {isAdmin && (
              <DropdownMenuItem variant="destructive" onClick={() => onAction("corbeille")}>
                <TrashBinIcon />
                {t("corbeille")}
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
