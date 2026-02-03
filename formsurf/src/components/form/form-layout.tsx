"use client";

/**
 * FormLayout - Responsive layout wrapper that adjusts to chat drawer state.
 *
 * On desktop (lg+): when chat drawer is open, adds right margin to prevent overlap.
 * On mobile: form always takes full width (chat is at bottom).
 * Margin is applied via data attribute + CSS in globals.css to avoid hydration issues.
 */

import type { ReactNode } from "react";
import { useChatDrawer } from "@/components/chat/chat-drawer";

type FormLayoutProps = {
  children: ReactNode;
  className?: string;
};

export function FormLayout({ children, className }: FormLayoutProps) {
  const { isOpen } = useChatDrawer();

  return (
    <main data-slot="form-layout" data-chat-open={isOpen} className={className}>
      {children}
    </main>
  );
}
