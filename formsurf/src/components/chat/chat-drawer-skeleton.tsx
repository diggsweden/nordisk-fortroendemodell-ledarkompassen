type ChatDrawerSkeletonProps = {
  title: string;
};

/**
 * Skeleton placeholder for ChatDrawer while loading.
 * Matches the drawer's size, position, and structure.
 */
export function ChatDrawerSkeleton({ title }: ChatDrawerSkeletonProps) {
  return (
    <aside
      aria-label={title}
      aria-busy="true"
      className="
        bg-chat-background fixed z-50 flex flex-col border shadow-lg
        inset-x-0 bottom-0 h-[50vh] max-h-[80vh] rounded-t-xl border-t
        lg:top-0 lg:right-0 lg:left-auto lg:h-full lg:max-h-none lg:w-(--chat-drawer-width) lg:rounded-none lg:border-t-0 lg:border-l
      "
    >
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
        <h2 className="text-sm font-medium">{title}</h2>
        <div className="bg-muted size-8 animate-pulse rounded-md" />
      </header>

      {/* Skeleton content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Messages area */}
        <div className="flex flex-1 flex-col gap-3 p-4">
          {/* Welcome message skeleton */}
          <div className="flex gap-3">
            <div className="bg-muted size-8 shrink-0 animate-pulse rounded-full" />
            <div className="flex flex-1 flex-col gap-2">
              <div className="bg-muted h-4 w-3/4 animate-pulse rounded" />
              <div className="bg-muted h-4 w-1/2 animate-pulse rounded" />
            </div>
          </div>
        </div>

        {/* Input area - matches PromptInput structure */}
        <div className="shrink-0 border-t px-4 pb-4 pt-4">
          <div className="bg-muted/50 flex flex-col rounded-lg border">
            {/* Textarea skeleton */}
            <div className="bg-muted m-2 min-h-16 animate-pulse rounded" />
            {/* Footer with tools and submit */}
            <div className="flex items-center justify-between px-2 pb-2">
              <div className="flex gap-1">
                <div className="bg-muted size-8 animate-pulse rounded" />
                <div className="bg-muted size-8 animate-pulse rounded" />
              </div>
              <div className="bg-muted size-8 animate-pulse rounded" />
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
