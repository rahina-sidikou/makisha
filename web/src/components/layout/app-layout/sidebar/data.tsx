import { paths } from "@/config/paths";
import {
  BanknoteUndoIcon,
  BellIcon,
  BoxIcon,
  CartIcon,
  DollarIcon,
  GearIcon,
  GlobeIcon,
  LayoutGridIcon,
  ListIcon,
  MapIcon,
  PieChartIcon,
  TrashBinIcon,
  TruckDeliveryIcon,
  UserCircleIcon,
  UserDollarIcon,
  UsersIcon,
} from "@/icons";
import type { MenuSection, NavItem } from "./types";

const pilotageItems: NavItem[] = [
  {
    icon: <LayoutGridIcon className="size-6" />,
    key: "vueEnsemble",
    path: paths.vueEnsemble,
  },
  {
    icon: <MapIcon className="size-6" />,
    key: "carte",
    path: paths.carte,
  },
  {
    icon: <BellIcon className="size-6" />,
    key: "alertes",
    path: paths.alertes,
  },
];

const terrainItems: NavItem[] = [
  {
    icon: <UsersIcon className="size-6" />,
    key: "commerciaux",
    path: paths.commerciaux,
  },
  {
    icon: <UserDollarIcon className="size-6" />,
    key: "revendeurs",
    path: paths.revendeurs,
  },
  {
    icon: <TruckDeliveryIcon className="size-6" />,
    key: "tournees",
    path: paths.tournees,
  },
];

const gestionItems: NavItem[] = [
  {
    icon: <CartIcon className="size-6" />,
    key: "ventes",
    subItems: [
      { key: "commandes", path: paths.commandes },
      { key: "catalogue", path: paths.catalogue },
      { key: "promotions", path: paths.promotions },
    ],
  },
  {
    icon: <BoxIcon className="size-6" />,
    key: "stock",
    subItems: [
      { key: "stockEtat", path: paths.stockEtat },
      { key: "stockMouvements", path: paths.stockMouvements },
      { key: "stockLots", path: paths.stockLots },
      { key: "entrepots", path: paths.entrepots },
    ],
  },
  {
    icon: <DollarIcon className="size-6" />,
    key: "finance",
    subItems: [
      { key: "paiements", path: paths.paiements },
      { key: "creances", path: paths.creances },
      { key: "relances", path: paths.relances },
    ],
  },
  {
    icon: <PieChartIcon className="size-6" />,
    key: "rapports",
    path: paths.rapports,
  },
];

const administrationItems: NavItem[] = [
  {
    icon: <UserCircleIcon className="size-6" />,
    key: "utilisateurs",
    path: paths.utilisateurs,
  },
  {
    icon: <GlobeIcon className="size-6" />,
    key: "zones",
    path: paths.zones,
  },
  {
    icon: <BanknoteUndoIcon className="size-6" />,
    key: "modesPaiement",
    path: paths.modesPaiement,
  },
  {
    icon: <GearIcon className="size-6" />,
    key: "reglages",
    path: paths.reglages,
  },
  {
    icon: <ListIcon className="size-6" />,
    key: "journal",
    path: paths.journal,
  },
  {
    icon: <TrashBinIcon className="size-6" />,
    key: "corbeille",
    path: paths.corbeille,
  },
];

export const menuSections: MenuSection[] = [
  { type: "pilotage", items: pilotageItems },
  { type: "terrain", items: terrainItems },
  { type: "gestion", items: gestionItems },
  { type: "administration", items: administrationItems, adminOnly: true },
];
