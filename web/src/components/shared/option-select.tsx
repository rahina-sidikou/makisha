import { useField } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export interface Option {
  value: string;
  label: string;
}

interface OptionSelectProps {
  value: string | null;
  onChange: (value: string) => void;
  options: Option[];
  placeholder?: string;
  size?: "sm" | "default" | "lg";
  className?: string;
  id?: string;
  disabled?: boolean;
  onBlur?: () => void;
  "aria-label"?: string;
  "aria-invalid"?: boolean;
}

/** Liste déroulante simple : une valeur parmi des options « valeur + libellé ». */
export function OptionSelect({
  value,
  onChange,
  options,
  placeholder,
  size,
  className,
  id,
  disabled,
  onBlur,
  "aria-label": ariaLabel,
  "aria-invalid": ariaInvalid,
}: OptionSelectProps) {
  const field = useField();

  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next) => {
        if (next !== null) onChange(next);
      }}
      disabled={disabled}
    >
      <SelectTrigger
        id={id ?? field?.id}
        size={size}
        className={className}
        onBlur={onBlur}
        aria-label={ariaLabel}
        aria-invalid={ariaInvalid ? "true" : undefined}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
