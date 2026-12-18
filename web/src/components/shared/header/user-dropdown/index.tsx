import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown";
import { paths } from "@/config/paths";
import { useAuth, useCurrentUser } from "@/contexts";
import { useTranslations } from "@/i18n";
import { ChevronDownIcon, LogOutIcon, UserCircleIcon } from "@/icons";
import { cn, getInitials } from "@/utils";
import { useState } from "react";
import { Link, useNavigate } from "react-router";

export default function UserDropdown() {
  const t = useTranslations("userDropdown");
  const tRoles = useTranslations("roles");
  const user = useCurrentUser();
  const { signOut } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const navigate = useNavigate();

  // Déconnexion volontaire : la prochaine connexion repart de l'accueil,
  // pas de la dernière page ouverte par la personne précédente.
  const handleSignOut = async () => {
    await signOut();
    void navigate(paths.connexion, { replace: true });
  };

  return (
    <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
      <DropdownMenuTrigger className="dropdown-toggle flex items-center text-gray-700 dark:text-gray-400">
        <Avatar className="me-3 size-11 rounded-lg">
          <AvatarFallback className="rounded-lg bg-brand-50 font-medium text-brand-600 dark:bg-brand-500/15 dark:text-brand-400">
            {getInitials(user.nomComplet)}
          </AvatarFallback>
        </Avatar>

        <span className="me-1 block max-w-40 truncate text-sm font-medium">
          {user.nomComplet}
        </span>

        <ChevronDownIcon
          className={cn(
            "size-5 text-gray-500 duration-200 dark:text-gray-400",
            isOpen ? "rotate-180" : "rotate-0",
          )}
        />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" sideOffset={12} className="w-65 p-3">
        <div className="px-3 py-2">
          <span className="block text-sm font-medium text-gray-700 dark:text-gray-400">
            {user.nomComplet}
          </span>
          {user.email && (
            <span className="mt-0.5 block truncate text-xs text-gray-500 dark:text-gray-400">
              {user.email}
            </span>
          )}
          <Badge variant="light" color="primary" size="sm" className="mt-2">
            {tRoles(user.role)}
          </Badge>
        </div>

        <DropdownMenuSeparator />

        <DropdownMenuItem render={<Link to={paths.profil} />}>
          <UserCircleIcon className="size-6" />
          {t("profile")}
        </DropdownMenuItem>

        <DropdownMenuSeparator />

        <DropdownMenuItem variant="destructive" onClick={() => void handleSignOut()}>
          <LogOutIcon />
          {t("signOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
