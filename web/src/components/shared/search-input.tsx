import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { SearchIcon } from "@/icons";

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  /** Sert aussi de nom au champ pour les lecteurs d'écran. */
  placeholder: string;
  className?: string;
}

/** Champ de recherche au-dessus d'un tableau. */
export function SearchInput({
  value,
  onChange,
  placeholder,
  className,
}: SearchInputProps) {
  return (
    <InputGroup className={className}>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
      />
    </InputGroup>
  );
}
