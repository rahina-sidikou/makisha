import { APP_NAME } from "@/config/app";
import { cn } from "@/utils";

interface LogoProps {
  /** Affiche seulement le symbole, sans le nom. */
  iconOnly?: boolean;
  /** Version claire, pour les fonds foncés. */
  inverted?: boolean;
  className?: string;
}

export function LogoIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className={cn("size-8 shrink-0", className)}
    >
      <rect width="40" height="40" rx="10" className="fill-brand-500" />
      {/* oreilles */}
      <ellipse cx="10" cy="17" rx="6.5" ry="8" fill="white" fillOpacity="0.7" />
      <ellipse cx="30" cy="17" rx="6.5" ry="8" fill="white" fillOpacity="0.7" />
      {/* tête et trompe */}
      <circle cx="20" cy="16.5" r="8.5" fill="white" />
      <path
        d="M20 21v6.5c0 2.2 1.6 3.5 4 3.5"
        stroke="white"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* yeux */}
      <circle cx="16.6" cy="16" r="1.3" className="fill-brand-500" />
      <circle cx="23.4" cy="16" r="1.3" className="fill-brand-500" />
    </svg>
  );
}

/** Logo des documents : celui de l'entreprise s'il a été donné (réglages), sinon l'éléphant. */
export function LogoEntreprise({ logo, nom, className }: { logo: string; nom: string; className?: string }) {
  return logo ? (
    <img src={logo} alt={nom} className={cn("size-12 shrink-0 object-contain", className)} />
  ) : (
    <LogoIcon className={className} />
  );
}

export default function Logo({ iconOnly, inverted, className }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoIcon />
      {!iconOnly && (
        <span
          className={cn(
            "text-2xl font-semibold tracking-tight",
            inverted ? "text-white" : "text-gray-900 dark:text-white",
          )}
        >
          {APP_NAME}
        </span>
      )}
    </span>
  );
}
