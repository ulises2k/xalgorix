import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { copyToClipboard, cn } from "@/lib/utils";

export function CopyButton({
  value,
  className,
  size = "icon",
  label,
  ariaLabel,
}: {
  value: string;
  className?: string;
  size?: "icon" | "sm";
  label?: string;
  ariaLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const accessibleLabel = label ? undefined : (ariaLabel ?? "Copy to clipboard");

  return (
    <Button
      type="button"
      size={size}
      variant="ghost"
      aria-label={accessibleLabel}
      title={copied ? "Copied" : (ariaLabel ?? label ?? "Copy to clipboard")}
      className={cn("text-muted-foreground hover:text-foreground", className)}
      onClick={async (e) => {
        e.stopPropagation();
        const ok = await copyToClipboard(value);
        if (ok) {
          if (timerRef.current !== null) {
            window.clearTimeout(timerRef.current);
          }
          setCopied(true);
          timerRef.current = window.setTimeout(() => {
            setCopied(false);
            timerRef.current = null;
          }, 1200);
        } else {
          toast.error("Failed to copy to clipboard");
        }
      }}
    >
      {copied ? (
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {label && <span className="text-xs">{copied ? "Copied" : label}</span>}
    </Button>
  );
}
