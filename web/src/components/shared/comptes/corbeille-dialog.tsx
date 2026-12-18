import { useTranslations } from "@/i18n";
import { archiverCompte, type CompteCible } from "@/lib/comptes";
import { ConfirmationDialog } from "./confirmation-dialog";

interface CorbeilleDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  compte: CompteCible | null;
  onDone: () => void;
}

/** Mettre un compte à la corbeille, ou l'en sortir (administrateur). */
export function CorbeilleDialog({
  open,
  onOpenChange,
  compte,
  onDone,
}: CorbeilleDialogProps) {
  const t = useTranslations("comptes.corbeille");

  if (!compte) return null;

  const archiver = compte.deleted_at === null;

  return (
    <ConfirmationDialog
      open={open}
      onOpenChange={onOpenChange}
      title={t(archiver ? "archiveTitle" : "restoreTitle", {
        name: compte.nom_complet,
      })}
      description={t(archiver ? "archiveDescription" : "restoreDescription")}
      confirmLabel={t(archiver ? "archive" : "restore")}
      destructive={archiver}
      action={() => archiverCompte(compte.id, archiver)}
      onDone={onDone}
    />
  );
}
