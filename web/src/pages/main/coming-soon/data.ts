import { paths } from "@/config/paths";
import {
  ArchiveIcon,
  BanknoteUndoIcon,
  BellIcon,
  BoxIcon,
  CartIcon,
  ClockIcon,
  DollarIcon,
  GearIcon,
  GlobeIcon,
  HourglassIcon,
  ListIcon,
  MailIcon,
  MovingBoxIcon,
  PieChartIcon,
  TagIcon,
  TicketIcon,
  TrashBinIcon,
  TruckDeliveryIcon,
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
  {
    key: "tournees",
    path: paths.tournees,
    module: 8,
    icon: TruckDeliveryIcon,
  },
  { key: "commandes", path: paths.commandes, module: 6, icon: CartIcon },
  { key: "catalogue", path: paths.catalogue, module: 5, icon: TagIcon },
  { key: "promotions", path: paths.promotions, module: 5, icon: TicketIcon },
  { key: "stockEtat", path: paths.stockEtat, module: 7, icon: BoxIcon },
  {
    key: "stockMouvements",
    path: paths.stockMouvements,
    module: 7,
    icon: MovingBoxIcon,
  },
  { key: "stockLots", path: paths.stockLots, module: 7, icon: HourglassIcon },
  { key: "entrepots", path: paths.entrepots, module: 7, icon: ArchiveIcon },
  { key: "paiements", path: paths.paiements, module: 9, icon: DollarIcon },
  { key: "creances", path: paths.creances, module: 9, icon: ClockIcon },
  { key: "relances", path: paths.relances, module: 9, icon: MailIcon },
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
