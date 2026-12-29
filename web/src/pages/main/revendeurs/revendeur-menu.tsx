import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { revendeurPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import {
  CheckCircleIcon,
  LinkIcon,
  LockIcon,
  MapIcon,
  PencilIcon,
  RegenerateIcon,
  TrashBinIcon,
  UserIcon,
  VerticalDotsIcon,
} from "@/icons";
import type { Revendeur } from "@/lib/revendeurs";
import { Link } from "react-router";
import type { RevendeurActionType } from "./data";

interface RevendeurMenuProps {
  revendeur: Revendeur;
  isAdmin: boolean;
  /** Le lien « Voir la fiche » est inutile sur la fiche elle-même. */
  showView?: boolean;
  onAction: (type: RevendeurActionType) => void;
}

/** Menu « ⋮ » d'un revendeur. */
export function RevendeurMenu({ revendeur, isAdmin, showView = true, onAction }: RevendeurMenuProps) {
  const t = useTranslations("revendeurs.actions");
  const archive = revendeur.deleted_at !== null;

  // À la corbeille : seul l'administrateur peut encore agir (restaurer).
  if (archive && !isAdmin) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="ghost" size="icon-sm" aria-label={t("menu", { nom: revendeur.nom })} />}
      >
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
              <DropdownMenuItem render={<Link to={revendeurPath(revendeur.id)} />}>
                <UserIcon />
                {t("voir")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => onAction("edit")}>
              <PencilIcon />
              {t("modifier")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAction("position")}>
              <MapIcon />
              {revendeur.latitude === null ? t("placer") : t("position")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAction("consultation")}>
              <LinkIcon />
              {t("consultation")}
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            {revendeur.statut === "suspendu" ? (
              <DropdownMenuItem onClick={() => onAction("lever")}>
                <CheckCircleIcon />
                {t("lever")}
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem onClick={() => onAction("suspendre")}>
                <LockIcon />
                {t("suspendre")}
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
