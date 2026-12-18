import Logo from "@/components/shared/logo";
import type { ReactNode } from "react";

interface AuthShellProps {
  title: string;
  description?: string;
  children: ReactNode;
}

/** Colonne de gauche des pages de connexion : logo, titre, contenu. */
export default function AuthShell({
  title,
  description,
  children,
}: AuthShellProps) {
  return (
    <div className="flex w-full flex-1 flex-col lg:w-1/2">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center">
        <Logo className="mb-10 lg:hidden" />

        <div className="mb-5 sm:mb-8">
          <h1 className="mb-2 text-title-sm font-semibold text-gray-800 sm:text-title-md dark:text-white/90">
            {title}
          </h1>
          {description && (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {description}
            </p>
          )}
        </div>

        {children}
      </div>
    </div>
  );
}
