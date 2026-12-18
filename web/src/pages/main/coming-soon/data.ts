import { paths } from "@/config/paths";
import {
  BanknoteUndoIcon,
  BellIcon,
  GearIcon,
  GlobeIcon,
  ListIcon,
  PieChartIcon,
  TrashBinIcon,
} from "@/icons";
import type { ComponentType } from "react";

export interface ComingSoonEntry {
  /** Clé du titre (sidebar.items) et de la description (pages). */
  key: string;
  path: string;
  /** Numéro du module qui construira la page (cahier des charges, section 8). */
  module: number;
  icon: ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

// Une entrée sort de cette liste dès que sa vraie page existe.
export const comingSoonPages: ComingSoonEntry[] = [
  { key: "alertes", path: paths.alertes, module: 10, icon: BellIcon },
  { key: "rapports", path: paths.rapports, module: 10, icon: PieChartIcon },
  {
    key: "zones",
    path: paths.zones,
    module: 11,
    icon: GlobeIcon,
    adminOnly: true,
  },
  {
    key: "modesPaiement",
    path: paths.modesPaiement,
    module: 11,
    icon: BanknoteUndoIcon,
    adminOnly: true,
  },
  {
    key: "reglages",
    path: paths.reglages,
    module: 11,
    icon: GearIcon,
    adminOnly: true,
  },
  {
    key: "journal",
    path: paths.journal,
    module: 11,
    icon: ListIcon,
    adminOnly: true,
  },
  {
    key: "corbeille",
    path: paths.corbeille,
    module: 11,
    icon: TrashBinIcon,
    adminOnly: true,
  },
];
