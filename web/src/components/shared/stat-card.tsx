import { Card } from "@/components/ui/card";
import type { ComponentType } from "react";

interface StatCardProps {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string;
  /** Précision à côté du chiffre : « sur 12 », « dont 3 avec commande ». */
  hint?: string;
}

/** Un chiffre clé, avec son icône. */
export function StatCard({ icon: Icon, label, value, hint }: StatCardProps) {
  return (
    <Card className="flex-row items-center gap-4 sm:p-5">
      <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-500 dark:bg-brand-500/15 dark:text-brand-400">
        <Icon className="size-6" />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
        <p className="mt-0.5 text-xl font-semibold text-gray-800 tabular-nums dark:text-white/90">
          {value}
          {hint && (
            <span className="ms-1.5 text-sm font-normal text-gray-500 dark:text-gray-400">
              {hint}
            </span>
          )}
        </p>
      </div>
    </Card>
  );
}
