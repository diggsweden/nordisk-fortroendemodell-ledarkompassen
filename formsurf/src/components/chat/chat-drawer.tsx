"use client";

/**
 * ChatDrawer - Slide-in chat drawer with toggle button.
 *
 * Renders a slide-in drawer from the right containing the chat widget.
 * Opens by default. Non-modal so users can interact with the form simultaneously.
 * FAB appears when drawer is closed to re-open it.
 * On mobile: max-height 80vh at bottom. On desktop: full height, 400px width on right.
 *
 * Provides context for other components to respond to drawer state.
 */

import {
  createContext,
  useContext,
  useState,
  useRef,
  type ReactNode,
} from "react";
import { MessageSquareIcon, XIcon } from "lucide-react";

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import ChatWidget from "./chat-widget";

/** Chat drawer width constant for layout calculations */
export const CHAT_DRAWER_WIDTH = 400;

type ChatDrawerContextValue = {
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
};

const ChatDrawerContext = createContext<ChatDrawerContextValue | null>(null);

/**
 * Hook to access chat drawer state.
 * Must be used within a ChatDrawerProvider.
 */
export function useChatDrawer(): ChatDrawerContextValue {
  const context = useContext(ChatDrawerContext);
  if (!context) {
    throw new Error("useChatDrawer must be used within a ChatDrawerProvider");
  }
  return context;
}

type ChatDrawerProviderProps = {
  children: ReactNode;
};

/**
 * Provider component that manages chat drawer state.
 * Wrap your layout with this to enable responsive form sizing.
 */
export function ChatDrawerProvider({ children }: ChatDrawerProviderProps) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <ChatDrawerContext.Provider value={{ isOpen, setIsOpen }}>
      {children}
    </ChatDrawerContext.Provider>
  );
}

type ChatDrawerProps = {
  /** Title displayed in the drawer header */
  title: string;
  /** Accessible description for screen readers */
  description?: string;
};

export function ChatDrawer({
  title,
  description = "AI assistant to help you fill out the form",
}: ChatDrawerProps) {
  const { isOpen, setIsOpen } = useChatDrawer();
  const fabRef = useRef<HTMLButtonElement>(null);

  const handleOpenChange = (open: boolean) => {
    setIsOpen(open);
    // Return focus to FAB when closing
    if (!open) {
      // Delay to allow animation to complete
      setTimeout(() => {
        fabRef.current?.focus();
      }, 200);
    }
  };

  return (
    <>
      {/* Floating Action Button - always rendered, visibility controlled by CSS for smooth transition */}
      <Button
        ref={fabRef}
        onClick={() => {
          setIsOpen(true);
        }}
        size="icon"
        className="fixed bottom-6 right-6 z-40 size-14 rounded-full shadow-lg transition-opacity duration-200 motion-reduce:transition-none"
        style={{
          opacity: isOpen ? 0 : 1,
          pointerEvents: isOpen ? "none" : "auto",
        }}
        aria-label="Open chat assistant"
        aria-expanded={isOpen}
        aria-controls="chat-drawer"
        tabIndex={isOpen ? -1 : 0}
      >
        <MessageSquareIcon className="size-6" />
      </Button>

      {/* Chat Drawer - non-modal for simultaneous form interaction */}
      <Sheet open={isOpen} onOpenChange={handleOpenChange} modal={false}>
        <SheetContent
          id="chat-drawer"
          role="complementary"
          aria-label={title}
          showCloseButton={false}
          showOverlay={false}
          className="p-0"
        >
          {/* Header with close button */}
          <SheetHeader className="border-b border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center justify-between">
              <SheetTitle>{title}</SheetTitle>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  handleOpenChange(false);
                }}
                className="size-8"
                aria-label="Close chat"
              >
                <XIcon className="size-4" />
              </Button>
            </div>
            <SheetDescription className="sr-only">
              {description}
            </SheetDescription>
          </SheetHeader>

          {/* Chat content */}
          <div className="flex-1 overflow-hidden">
            <ChatWidget />
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
