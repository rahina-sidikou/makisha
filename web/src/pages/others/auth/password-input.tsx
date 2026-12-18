import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import { useTranslations } from "@/i18n";
import { EyeCloseIcon, EyeIcon } from "@/icons";
import { useState, type ComponentProps } from "react";

type PasswordInputProps = Omit<ComponentProps<typeof InputGroupInput>, "type">;

/** Champ mot de passe avec le bouton afficher / masquer. */
export default function PasswordInput(props: PasswordInputProps) {
  const t = useTranslations("auth.signIn");
  const [visible, setVisible] = useState(false);

  return (
    <InputGroup>
      <InputGroupInput {...props} type={visible ? "text" : "password"} />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? t("hidePassword") : t("showPassword")}
          className="text-gray-500 dark:text-gray-400"
        >
          {visible ? (
            <EyeIcon className="text-current" />
          ) : (
            <EyeCloseIcon className="text-current" />
          )}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
