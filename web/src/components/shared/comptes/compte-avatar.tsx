import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn, getInitials } from "@/utils";

interface CompteAvatarProps {
  nom: string;
  photoUrl?: string | null;
  size?: "default" | "sm" | "lg" | "xl";
  /** Compte désactivé ou à la corbeille : avatar grisé. */
  muted?: boolean;
}

/** Photo de la personne, ou ses initiales tant qu'elle n'en a pas. */
export function CompteAvatar({
  nom,
  photoUrl,
  size = "default",
  muted = false,
}: CompteAvatarProps) {
  return (
    <Avatar size={size}>
      {photoUrl && <AvatarImage src={photoUrl} alt="" />}
      <AvatarFallback
        className={cn(
          "font-medium",
          muted
            ? "bg-gray-100 text-gray-500 dark:bg-white/5 dark:text-gray-400"
            : "bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-400",
        )}
      >
        {getInitials(nom)}
      </AvatarFallback>
    </Avatar>
  );
}
