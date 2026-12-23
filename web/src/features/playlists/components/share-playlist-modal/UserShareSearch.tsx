import { useCallback, useEffect, useRef, useState } from 'react';
import { ComboBox } from '../../../../components/ui/kit/ComboBox.js';
import { api } from '../../../../lib/api.js';
import type { LookupUser } from './types.js';

export function UserShareSearch({
  excludeIds,
  resetKey,
  onSelect,
}: {
  excludeIds: Set<string>;
  resetKey: number;
  onSelect: (user: LookupUser | null) => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<LookupUser[]>([]);
  const [loading, setLoading] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeqRef = useRef(0);
  const excludeRef = useRef(excludeIds);
  excludeRef.current = excludeIds;

  useEffect(() => {
    setQuery('');
    setResults([]);
    onSelect(null);
  }, [resetKey, onSelect]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const fetchUsers = useCallback(
    async (input: string) => {
      const seq = ++requestSeqRef.current;
      setLoading(true);
      try {
        const res = await api<{ users: LookupUser[] }>(`/users/lookup?q=${encodeURIComponent(input)}`);
        if (seq !== requestSeqRef.current) return;
        const filtered = res.users.filter((u) => !excludeRef.current.has(u.id));
        setResults(filtered);
      } catch {
        if (seq === requestSeqRef.current) setResults([]);
      } finally {
        if (seq === requestSeqRef.current) setLoading(false);
      }
    },
    [],
  );

  return (
    <ComboBox
      aria-label="Search users"
      placeholder="Search users…"
      inputValue={query}
      onInputChange={(value) => {
        setQuery(value);
        onSelect(null);
        if (timerRef.current) clearTimeout(timerRef.current);
        timerRef.current = setTimeout(() => void fetchUsers(value), 200);
      }}
      options={results.map((u) => ({
        value: u.id,
        label: u.username,
        textValue: u.username,
      }))}
      selectedKey={null}
      onSelectionChange={(key) => {
        const user = results.find((u) => u.id === key) ?? null;
        if (user) {
          setQuery(user.username);
          onSelect(user);
        }
      }}
      isPending={loading}
      emptyMessage="No matching users"
      allowsCustomValue
      shouldFilter={false}
      hideToggle
      wrapperClassName="flex-1"
    />
  );
}
