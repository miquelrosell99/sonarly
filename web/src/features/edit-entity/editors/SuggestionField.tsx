import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import { ComboBox } from '../../../components/ui/kit/ComboBox.js';
import { api } from '../../../lib/api.js';

export type AutocompleteField = 'artist' | 'album' | 'albumArtist' | 'genre' | 'releaseType';

const CREATE_VALUE_KEY = '__custom-create';

interface SuggestionFieldProps {
  field: AutocompleteField;
  value: string;
  onChangeValue: (value: string) => void;
  onValueSelect?: (value: string) => void;
  onInputKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
  placeholder?: string;
  isDisabled?: boolean;
  inputClassName?: string;
  wrapperClassName?: string;
  id?: string;
  defaultLimit?: number;
  delay?: number;
  'aria-label'?: string;
  inputRef?: Ref<HTMLInputElement>;
}

export function SuggestionField({
  field,
  value,
  onChangeValue,
  onValueSelect,
  onInputKeyDown,
  placeholder,
  isDisabled,
  inputClassName,
  wrapperClassName,
  id,
  defaultLimit = 5,
  delay = 200,
  'aria-label': ariaLabel,
  inputRef,
}: SuggestionFieldProps) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [openMenu, setOpenMenu] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const fetchSuggestions = useCallback(
    async (input: string) => {
      const seq = ++requestSeqRef.current;
      setIsLoading(true);
      try {
        const res = await api<{ suggestions: string[] }>(
          `/suggestions?field=${field}&q=${encodeURIComponent(input)}&limit=${defaultLimit}`,
        );
        if (seq === requestSeqRef.current) {
          setSuggestions(res.suggestions);
          setOpenMenu(true);
        }
      } catch {
        if (seq === requestSeqRef.current) setSuggestions([]);
      } finally {
        if (seq === requestSeqRef.current) setIsLoading(false);
      }
    },
    [field, defaultLimit],
  );

  const closeMenu = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    requestSeqRef.current += 1;
    setOpenMenu(false);
  }, []);

  const trimmed = value.trim();
  const hasExactMatch = suggestions.some((s) => s.toLowerCase() === trimmed.toLowerCase());
  const options = [
    ...(trimmed && !hasExactMatch
      ? [{ value: CREATE_VALUE_KEY, label: `Create "${trimmed}"`, textValue: `Create ${trimmed}` }]
      : []),
    ...suggestions.map((s) => ({ value: s, label: s, textValue: s })),
  ];

  return (
    <ComboBox
      id={id}
      aria-label={ariaLabel}
      inputValue={value}
      onInputChange={(next) => {
        onChangeValue(next);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => void fetchSuggestions(next), delay);
      }}
      isOpen={openMenu}
      onOpenChange={setOpenMenu}
      onFocus={() => {
        void fetchSuggestions(value);
      }}
      options={options}
      selectedKey={null}
      onSelectionChange={(key) => {
        if (key == null) return;
        closeMenu();
        const chosen = key === CREATE_VALUE_KEY ? trimmed : key;
        onChangeValue(chosen);
        onValueSelect?.(chosen);
      }}
      onCustomValueCommit={(raw) => {
        const chosen = raw.trim();
        if (!chosen) return;
        closeMenu();
        onChangeValue(chosen);
        onValueSelect?.(chosen);
      }}
      onInputKeyDown={onInputKeyDown}
      placeholder={placeholder}
      isDisabled={isDisabled}
      isPending={isLoading}
      emptyMessage="No suggestions"
      allowsCustomValue
      shouldFilter={false}
      hideToggle
      inputClassName={inputClassName}
      wrapperClassName={wrapperClassName}
      inputRef={inputRef}
    />
  );
}
