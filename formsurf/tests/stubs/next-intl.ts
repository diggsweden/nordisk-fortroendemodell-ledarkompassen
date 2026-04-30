/** Stub for next-intl in integration tests (outside Next.js runtime). */
export const useTranslations = () => (key: string) => key;
export const useLocale = () => "en";
export const useMessages = () => ({});
export const useTimeZone = () => "UTC";
export const useNow = () => new Date();
export const useFormatter = () => ({
  dateTime: (date: Date) => date.toISOString(),
  number: (num: number) => num.toString(),
  relativeTime: () => "",
});
export const getTranslations = async () => (key: string) => key;
export const getLocale = async () => "en";
export const getMessages = async () => ({});
