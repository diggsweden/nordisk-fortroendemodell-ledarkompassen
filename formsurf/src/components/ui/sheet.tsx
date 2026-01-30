"use client";

import * as DialogPrimitive from "@radix-ui/react-dialog";
import { XIcon } from "lucide-react";
import type * as React from "react";

import { cn } from "@/lib/utils";

type SheetProps = React.ComponentProps<typeof DialogPrimitive.Root> & {
  /** When false, disables click-outside-to-close and removes overlay */
  modal?: boolean;
};

function Sheet({ modal = true, ...props }: SheetProps) {
  return <DialogPrimitive.Root data-slot="sheet" modal={modal} {...props} />;
}

function SheetTrigger({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Trigger>) {
  return <DialogPrimitive.Trigger data-slot="sheet-trigger" {...props} />;
}

function SheetPortal({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Portal>) {
  return <DialogPrimitive.Portal data-slot="sheet-portal" {...props} />;
}

function SheetClose({
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Close>) {
  return <DialogPrimitive.Close data-slot="sheet-close" {...props} />;
}

function SheetOverlay({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Overlay>) {
  return (
    <DialogPrimitive.Overlay
      data-slot="sheet-overlay"
      className={cn(
        // Animations with reduced-motion support
        "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out",
        "motion-safe:data-[state=closed]:fade-out-0 motion-safe:data-[state=open]:fade-in-0",
        "fixed inset-0 z-50 bg-black/50",
        className,
      )}
      {...props}
    />
  );
}

type SheetContentProps = React.ComponentProps<
  typeof DialogPrimitive.Content
> & {
  showCloseButton?: boolean;
  /** When false, no overlay is rendered (for non-modal sheets) */
  showOverlay?: boolean;
};

function SheetContent({
  className,
  children,
  showCloseButton = true,
  showOverlay = true,
  ...props
}: SheetContentProps) {
  return (
    <SheetPortal>
      {showOverlay && <SheetOverlay />}
      <DialogPrimitive.Content
        data-slot="sheet-content"
        className={cn(
          // Base styles
          "bg-background fixed z-50 flex flex-col border shadow-lg outline-none",
          // Mobile: full width at bottom, slide up (using tw-animate-css)
          "inset-x-0 bottom-0 w-full max-h-[80vh] h-[50vh] rounded-t-xl border-t",
          "motion-safe:data-[state=open]:animate-in motion-safe:data-[state=closed]:animate-out",
          "motion-safe:duration-300 motion-safe:ease-in-out",
          "motion-safe:data-[state=closed]:slide-out-to-bottom motion-safe:data-[state=open]:slide-in-from-bottom",
          // Desktop (lg+): full height on right edge
          // Custom horizontal drawer animation is applied via globals.css
          "lg:top-0 lg:bottom-0 lg:right-0 lg:left-auto lg:h-full lg:max-h-none lg:w-(--chat-drawer-width) lg:rounded-none lg:border-t-0 lg:border-l",
          className,
        )}
        // Prevent focus trap issues for non-modal
        onPointerDownOutside={(e) => {
          // Allow interaction with elements outside when non-modal
          if (!showOverlay) {
            e.preventDefault();
          }
        }}
        onInteractOutside={(e) => {
          if (!showOverlay) {
            e.preventDefault();
          }
        }}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="sheet-close"
            className="ring-offset-background focus:ring-ring absolute top-4 right-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 focus:ring-2 focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none"
          >
            <XIcon className="size-4" />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </SheetPortal>
  );
}

function SheetHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-header"
      className={cn("flex shrink-0 flex-col gap-2 px-4 py-3", className)}
      {...props}
    />
  );
}

function SheetFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="sheet-footer"
      className={cn("flex shrink-0 flex-col gap-2 px-4 py-3", className)}
      {...props}
    />
  );
}

function SheetTitle({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Title>) {
  return (
    <DialogPrimitive.Title
      data-slot="sheet-title"
      className={cn("text-sm font-medium text-foreground", className)}
      {...props}
    />
  );
}

function SheetDescription({
  className,
  ...props
}: React.ComponentProps<typeof DialogPrimitive.Description>) {
  return (
    <DialogPrimitive.Description
      data-slot="sheet-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

export {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetOverlay,
  SheetPortal,
  SheetTitle,
  SheetTrigger,
};
