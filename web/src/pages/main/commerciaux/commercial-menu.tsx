import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { commercialPath } from "@/config/paths";
import { useTranslations } from "@/i18n";
import {
  ArrowLeftRightIcon,
  CheckCircleIcon,
  KeyIcon,
  LockIcon,
  PencilIcon,
  RegenerateIcon,
  TargetIcon,
  TrashBinIcon,
  UserIcon,
  VerticalDotsIcon,
} from "@/icons";
import type { Commercial } from "@/lib/comptes";
import { Link } from "react-router";
import type { CommercialActionType } from "./data";

interface CommercialMenuProps {
  commercial: Commercial;
  isAdmin: boolean;
  /** Sur la liste : un lien vers la fiche. Inutile sur la fiche elle-même. */
  showView?: boolean;
  onAction: (type: CommercialActionType) => void;
}

/** Menu « ⋮ » d'un commercial : tout ce que l'on peut faire sur son compte. */
export function CommercialMenu({
  commercial,
  isAdmin,
  showView = false,
  onAction,
}: CommercialMenuProps) {
  const t = useTranslations("comptes.actions");
  const archived = commercial.deleted_at !== null;

  // À la corbeille, la seule action possible est de restaurer (administrateur).
  if (archived && !isAdmin) return null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("menu", { name: commercial.nom_complet })}
          />
        }
      >
        <VerticalDotsIcon />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end">
        {archived ? (
          <DropdownMenuItem onClick={() => onAction("corbeille")}>
            <RegenerateIcon />
            {t("restore")}
          </DropdownMenuItem>
        ) : (
          <>
            {showView && (
              <DropdownMenuItem
                render={<Link to={commercialPath(commercial.id)} />}
              >
                <UserIcon />
                {t("view")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => onAction("edit")}>
              <PencilIcon />
              {t("edit")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAction("objectifs")}>
              <TargetIcon />
              {t("objectives")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={commercial.nb_revendeurs === 0}
              onClick={() => onAction("reattribuer")}
            >
              <ArrowLeftRightIcon />
              {t("reassign")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => onAction("motDePasse")}>
              <KeyIcon />
              {t("resetPassword")}
            </DropdownMenuItem>

            <DropdownMenuSeparator />

            <DropdownMenuItem onClick={() => onAction("statut")}>
              {commercial.actif ? <LockIcon /> : <CheckCircleIcon />}
              {t(commercial.actif ? "deactivate" : "reactivate")}
            </DropdownMenuItem>
            {isAdmin && (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onAction("corbeille")}
              >
                <TrashBinIcon />
                {t("archive")}
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
