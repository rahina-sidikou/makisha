import { IDLE_LIMIT_MS } from "@/config/app";
import { supabase } from "@/lib/supabase";
import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type Role =
  | "administrateur"
  | "superviseur"
  | "commercial"
  | "revendeur";

/** Seuls ces rôles ouvrent le tableau de bord. */
export type SiegeRole = Extract<Role, "administrateur" | "superviseur">;

export interface CurrentUser {
  id: string;
  nomComplet: string;
  telephone: string | null;
  email: string | null;
  role: SiegeRole;
  /** Mot de passe remis par le siège : à remplacer avant d'aller plus loin. */
  motDePasseProvisoire: boolean;
}

export type AuthStatus = "loading" | "signedOut" | "signedIn";

/** Pourquoi une session a été fermée d'office. */
export type Refusal = "notAllowed" | "inactive" | "idle" | "unavailable";

export type SignInError =
  | "invalidCredentials"
  | "tooManyAttempts"
  | "unavailable";

type AuthContextType = {
  status: AuthStatus;
  user: CurrentUser | null;
  refusal: Refusal | null;
  signIn: (email: string, password: string) => Promise<SignInError | null>;
  signOut: () => Promise<void>;
  /** Relit la fiche après un changement fait par l'utilisateur lui-même. */
  refreshProfile: () => Promise<void>;
};

interface ProfileRow {
  nom_complet: string;
  telephone: string | null;
  role: Role;
  actif: boolean;
  deleted_at: string | null;
  mot_de_passe_provisoire: boolean;
}

const fetchProfile = (id: string) =>
  supabase
    .from("profiles")
    .select(
      "nom_complet, telephone, role, actif, deleted_at, mot_de_passe_provisoire",
    )
    .eq("id", id)
    .maybeSingle<ProfileRow>();

const ACTIVITY_KEY = "makisha:derniere-activite";
const ACTIVITY_EVENTS = ["pointerdown", "keydown", "wheel"] as const;
const ACTIVITY_WRITE_INTERVAL_MS = 10_000;
const IDLE_CHECK_INTERVAL_MS = 30_000;

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const isSiegeRole = (role: Role): role is SiegeRole =>
  role === "administrateur" || role === "superviseur";

// L'heure de la dernière action est partagée entre les onglets.
const markActivity = () => {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
  } catch {
    // stockage indisponible : la déconnexion automatique ne s'applique pas
  }
};

const clearActivity = () => {
  try {
    localStorage.removeItem(ACTIVITY_KEY);
  } catch {
    // rien à effacer
  }
};

const isIdle = () => {
  try {
    const last = Number(localStorage.getItem(ACTIVITY_KEY));
    return last > 0 && Date.now() - last > IDLE_LIMIT_MS;
  } catch {
    return false;
  }
};

// Un lien reçu par e-mail ouvre une session neuve, pas une session restée inactive.
if (/[#&?](access_token|code|token_hash)=/.test(window.location.href)) {
  markActivity();
}

// "local" : ne ferme que ce navigateur, pas l'application mobile du même compte.
const closeSession = async () => {
  clearActivity();
  await supabase.auth.signOut({ scope: "local" });
};

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined : la session enregistrée n'a pas encore été lue
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [verified, setVerified] = useState<CurrentUser | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);

  const userId = session?.user.id;
  const email = session?.user.email ?? null;

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (!next) setVerified(null);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) return;

    let cancelled = false;

    const refuse = (reason: Refusal) => {
      setRefusal(reason);
      void closeSession();
    };

    const verify = async () => {
      const { data, error } = await fetchProfile(userId);

      if (cancelled) return;

      if (error) return refuse("unavailable");
      if (!data || !isSiegeRole(data.role)) return refuse("notAllowed");
      if (!data.actif || data.deleted_at) return refuse("inactive");
      if (isIdle()) return refuse("idle");

      markActivity();
      setVerified({
        id: userId,
        nomComplet: data.nom_complet,
        telephone: data.telephone,
        email,
        role: data.role,
        motDePasseProvisoire: data.mot_de_passe_provisoire,
      });
    };

    void verify();

    return () => {
      cancelled = true;
    };
  }, [userId, email]);

  const user = verified && verified.id === userId ? verified : null;
  const status: AuthStatus =
    session === undefined
      ? "loading"
      : !session
        ? "signedOut"
        : user
          ? "signedIn"
          : "loading";

  useEffect(() => {
    if (status !== "signedIn") return;

    let lastWrite = Date.now();

    const expireIfIdle = () => {
      if (!isIdle()) return false;
      setRefusal("idle");
      void closeSession();
      return true;
    };

    const handleActivity = () => {
      const now = Date.now();
      if (now - lastWrite < ACTIVITY_WRITE_INTERVAL_MS) return;
      if (expireIfIdle()) return;
      lastWrite = now;
      markActivity();
    };

    const timer = window.setInterval(expireIfIdle, IDLE_CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", expireIfIdle);
    for (const name of ACTIVITY_EVENTS) {
      window.addEventListener(name, handleActivity, { passive: true });
    }

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", expireIfIdle);
      for (const name of ACTIVITY_EVENTS) {
        window.removeEventListener(name, handleActivity);
      }
    };
  }, [status]);

  const signIn = async (
    emailInput: string,
    password: string,
  ): Promise<SignInError | null> => {
    setRefusal(null);
    markActivity();

    const { error } = await supabase.auth.signInWithPassword({
      email: emailInput,
      password,
    });

    if (!error) return null;
    if (error.status === 429) return "tooManyAttempts";
    if (error.status && error.status >= 400 && error.status < 500) {
      return "invalidCredentials";
    }
    return "unavailable";
  };

  const signOut = async () => {
    setRefusal(null);
    await closeSession();
  };

  const refreshProfile = async () => {
    if (!userId) return;

    const { data } = await fetchProfile(userId);
    if (!data) return;

    setVerified((current) =>
      current && current.id === userId
        ? {
            ...current,
            nomComplet: data.nom_complet,
            telephone: data.telephone,
            motDePasseProvisoire: data.mot_de_passe_provisoire,
          }
        : current,
    );
  };

  return (
    <AuthContext.Provider
      value={{ status, user, refusal, signIn, signOut, refreshProfile }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

/** Utilisateur connecté ; à appeler uniquement dans les pages protégées. */
export const useCurrentUser = () => {
  const { user } = useAuth();
  if (!user) {
    throw new Error("useCurrentUser must be used inside a protected route");
  }
  return user;
};
