import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/routing';

export default async function Home() {
  const t = await getTranslations('home');

  return (
    <div className="flex min-h-screen items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex min-h-screen w-full max-w-3xl flex-col items-center justify-center gap-8 py-32 px-16 bg-white dark:bg-black">
        <div className="flex flex-col items-center gap-4 text-center">
          <h1 className="text-4xl font-semibold tracking-tight text-black dark:text-zinc-50">
            {t('title')}
          </h1>
          <p className="max-w-md text-lg leading-8 text-zinc-600 dark:text-zinc-400">
            {t('description')}
          </p>
        </div>

        {/* Language switcher */}
        <div className="flex gap-4 text-sm">
          <Link
            href="/"
            locale="en"
            className="px-3 py-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            English
          </Link>
          <Link
            href="/"
            locale="sv"
            className="px-3 py-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
          >
            Svenska
          </Link>
        </div>
      </main>
    </div>
  );
}
