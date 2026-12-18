import React from "react";

export type MenuType = "pilotage" | "terrain" | "gestion" | "administration";

export interface SubItem {
  key: string;
  path: string;
  pro?: boolean;
  new?: boolean;
  target?: string;
}

export interface NavItem {
  key: string;
  icon: React.ReactNode;
  path?: string;
  new?: boolean;
  target?: string;
  subItems?: SubItem[];
}

export interface MenuSection {
  type: MenuType;
  items: NavItem[];
  /** Groupe visible uniquement par l'administrateur. */
  adminOnly?: boolean;
}
