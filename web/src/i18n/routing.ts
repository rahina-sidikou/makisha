export const routing = {
  locales: ["fr"] as const,
  defaultLocale: "fr",
} as const;

export type Locale = (typeof routing.locales)[number];

export const isLocale = (v: unknown): v is Locale =>
  routing.locales.includes(v as Locale);

const RTL_LOCALES: readonly Locale[] = [];

export const isRtl = (locale: Locale): boolean => RTL_LOCALES.includes(locale);
