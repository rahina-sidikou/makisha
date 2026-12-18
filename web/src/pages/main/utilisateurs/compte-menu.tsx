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
  CheckCircleIcon,
  KeyIcon,
  LockIcon,
  PencilIcon,
  RegenerateIcon,
  TrashBinIcon,
  UserIcon,
  VerticalDotsIcon,
} from "@/icons";
import type { Compte } from "@/lib/comptes";
import { Link } from "react-router";
import type { CompteActionType } from "./types";

interface CompteMenuProps {
  compte: Compte;
  /** Son propre compte : on ne se désactive pas et on ne se supprime pas soi-même. */
  isSelf: boolean;
  onAction: (type: CompteActionType) => void;
}

/** Menu « ⋮ » d'un compte : tout ce que l'administrateur peut en faire. */
export function CompteMenu({ compte, isSelf, onAction }: CompteMenuProps) {
  const t = useTranslations("comptes.actions");
  const archived = compte.deleted_at !== null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("menu", { name: compte.nom_complet })}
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
            {compte.role === "commercial" && (
              <DropdownMenuItem render={<Link to={commercialPath(compte.id)} />}>
                <UserIcon />
                {t("view")}
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => onAction("edit")}>
              <PencilIcon />
              {t("edit")}
            </DropdownMenuItem>

            {!isSelf && (
              <>
                <DropdownMenuItem onClick={() => onAction("motDePasse")}>
                  <KeyIcon />
                  {t("resetPassword")}
                </DropdownMenuItem>

                <DropdownMenuSeparator />

                <DropdownMenuItem onClick={() => onAction("statut")}>
                  {compte.actif ? <LockIcon /> : <CheckCircleIcon />}
                  {t(compte.actif ? "deactivate" : "reactivate")}
                </DropdownMenuItem>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => onAction("corbeille")}
                >
                  <TrashBinIcon />
                  {t("archive")}
                </DropdownMenuItem>
              </>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
