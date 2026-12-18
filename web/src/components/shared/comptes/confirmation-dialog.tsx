import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTranslations } from "@/i18n";
import { OctagonAlertIcon } from "@/icons";
import type { ActionFailure } from "@/lib/comptes";
import { useState, type ReactNode } from "react";

interface ConfirmationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  destructive?: boolean;
  /** Ce qui est fait à la confirmation ; renvoie l'échec, ou null si tout va bien. */
  action: () => Promise<ActionFailure | null>;
  onDone: () => void;
  children?: ReactNode;
}

/** Demande de confirmation avant une action sur un compte. */
export function ConfirmationDialog({
  open,
  onOpenChange,
  ...content
}: ConfirmationDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <Confirmation {...content} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

type ConfirmationProps = Omit<
  ConfirmationDialogProps,
  "open" | "onOpenChange"
> & { onClose: () => void };

// Monté avec la fenêtre : l'état repart de zéro à chaque ouverture.
function Confirmation({
  title,
  description,
  confirmLabel,
  destructive = false,
  action,
  onDone,
  onClose,
  children,
}: ConfirmationProps) {
  const t = useTranslations("comptes");
  const tCommon = useTranslations("common");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<ActionFailure | null>(null);

  const confirm = async () => {
    setPending(true);
    setFailure(null);

    const result = await action();
    setPending(false);

    if (result) {
      setFailure(result);
      return;
    }

    onDone();
    onClose();
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
      </DialogHeader>

      {children}

      {failure && (
        <Alert variant="destructive">
          <OctagonAlertIcon />
          <AlertDescription className="text-gray-700 dark:text-gray-300">
            {failure.message ?? t("failed")}
          </AlertDescription>
        </Alert>
      )}

      <DialogFooter>
        <Button
          type="button"
          variant="outline"
          onClick={onClose}
          disabled={pending}
        >
          {tCommon("cancel")}
        </Button>
        <Button
          type="button"
          variant={destructive ? "destructive" : "default"}
          onClick={confirm}
          disabled={pending}
        >
          {confirmLabel}
        </Button>
      </DialogFooter>
    </>
  );
}
