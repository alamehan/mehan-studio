export type StudioLocale = "en" | "id";

export interface BilingualCopy {
  readonly en: string;
  readonly id: string;
}

export function t(locale: StudioLocale, en: string, id: string): string {
  return locale === "id" ? id : en;
}

export function resolveCopy(locale: StudioLocale, copy: BilingualCopy): string {
  return locale === "id" ? copy.id : copy.en;
}
