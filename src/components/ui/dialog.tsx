import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/utils";

export const Dialog = DialogPrimitive.Root;

type DialogContentProps = ComponentProps<typeof DialogPrimitive.Popup> & {
  title?: string;
  description?: string;
  backdropClassName?: string;
  backdropStyle?: CSSProperties;
};

export function DialogContent({
  className,
  children,
  title,
  description,
  backdropClassName,
  backdropStyle,
  ...props
}: DialogContentProps) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop
        style={backdropStyle}
        className={cn(
          "dialog-backdrop fixed inset-0 z-40 bg-black/40 backdrop-blur-sm",
          backdropClassName,
        )}
      />
      <DialogPrimitive.Popup
        className={cn(
          "dialog-popup fixed left-1/2 top-1/2 z-50 max-h-[min(88dvh,780px)] w-[min(92vw,840px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto overscroll-contain rounded-[16px] border border-line bg-surface p-5 shadow-[0_30px_80px_-42px_rgba(0,0,0,0.5)]",
          className,
        )}
        {...props}
      >
        {title && <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>}
        {description && (
          <DialogPrimitive.Description className="sr-only">
            {description}
          </DialogPrimitive.Description>
        )}
        {children}
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}
