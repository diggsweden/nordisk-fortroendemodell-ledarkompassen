"use client";

export default function RouteRoot({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <main
      data-chat-route=""
      className={className}
      ref={(node) => {
        node?.setAttribute("data-chat-route", "");

        // Enable padding-right transitions only after the initial paint.
        // Double rAF ensures the browser has painted the layout with the
        // correct padding before transitions are enabled, preventing
        // an unwanted animation during client-side navigation.
        let cancelled = false;
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!cancelled && node) {
              node.setAttribute("data-settled", "");
            }
          });
        });

        return () => {
          cancelled = true;
          node?.removeAttribute("data-chat-route");
          node?.removeAttribute("data-settled");
        };
      }}
    >
      {children}
    </main>
  );
}
