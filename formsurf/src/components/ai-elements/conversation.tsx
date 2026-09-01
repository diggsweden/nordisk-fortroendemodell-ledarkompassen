"use client";

import { ArrowDownIcon } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps } from "react";
import { useCallback } from "react";
import { StickToBottom, useStickToBottomContext } from "use-stick-to-bottom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ConversationProps = ComponentProps<typeof StickToBottom> & {
  /**
   * True while the assistant is generating into the log. Exposed as
   * `aria-busy` so assistive tech knows the region is mid-update.
   */
  isStreaming?: boolean;
};

export const Conversation = ({
  className,
  "aria-label": ariaLabel,
  isStreaming = false,
  ...props
}: ConversationProps) => {
  const t = useTranslations("chat.conversation");

  return (
    <StickToBottom
      className={cn("relative flex-1 overflow-y-hidden", className)}
      initial="smooth"
      resize="smooth"
      // Deliberately not a live region, and not role="log" (which implies
      // aria-live="polite"). Assistant text lands here token by token, so a
      // live region turned every mutation into its own utterance and screen
      // readers read the first syllable of each word before the next token
      // interrupted it. The completed message is announced once, off-screen,
      // by AssistantMessageAnnouncer instead — the same split Microsoft's
      // BotFramework-WebChat uses (labelled role="group" transcript, separate
      // "live region twin"): https://github.com/microsoft/BotFramework-WebChat/issues/3236
      role="group"
      aria-label={ariaLabel ?? t("ariaLabel")}
      aria-busy={isStreaming}
      {...props}
    />
  );
};

export type ConversationContentProps = ComponentProps<
  typeof StickToBottom.Content
>;

export const ConversationContent = ({
  className,
  ...props
}: ConversationContentProps) => (
  <StickToBottom.Content
    className={cn("flex flex-col gap-8 p-4", className)}
    {...props}
  />
);

export type ConversationEmptyStateProps = ComponentProps<"div"> & {
  icon?: React.ReactNode;
};

export const ConversationEmptyState = ({
  className,
  icon,
  children,
  ...props
}: ConversationEmptyStateProps) => {
  const t = useTranslations("chat.conversation");

  return (
    <div
      className={cn(
        "flex size-full flex-col items-center justify-center gap-3 p-8 text-center",
        className,
      )}
      {...props}
    >
      {children ?? (
        <>
          {icon && <div className="text-muted-foreground">{icon}</div>}
          <div className="space-y-1">
            <h3 className="font-medium text-sm">{t("noMessagesTitle")}</h3>
            <p className="text-muted-foreground text-sm">
              {t("noMessagesDescription")}
            </p>
          </div>
        </>
      )}
    </div>
  );
};

export type ConversationScrollButtonProps = ComponentProps<typeof Button>;

export const ConversationScrollButton = ({
  className,
  ...props
}: ConversationScrollButtonProps) => {
  const { isAtBottom, scrollToBottom } = useStickToBottomContext();

  const handleScrollToBottom = useCallback(() => {
    scrollToBottom();
  }, [scrollToBottom]);

  return (
    !isAtBottom && (
      <Button
        className={cn(
          "absolute bottom-4 left-[50%] translate-x-[-50%] rounded-full",
          className,
        )}
        onClick={handleScrollToBottom}
        size="icon"
        type="button"
        variant="outline"
        {...props}
      >
        <ArrowDownIcon className="size-4" />
      </Button>
    )
  );
};
