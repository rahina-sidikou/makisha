import type { Compte } from "@/lib/comptes";

/** Ce que l'administrateur peut faire sur un compte depuis la liste. */
export type CompteActionType = "edit" | "motDePasse" | "statut" | "corbeille";

export type CompteAction =
  | { type: "create" }
  | { type: CompteActionType; compte: Compte };
