/** Stub for next-intl/server */
export const getTranslations = async () => (key: string) => key;
export const getLocale = async () => "en";
export const getMessages = async () => ({});
export const getFormatter = async () => ({
  dateTime: (date: Date) => date.toISOString(),
  number: (num: number) => num.toString(),
});
export const getNow = async () => new Date();
export const getTimeZone = async () => "UTC";
