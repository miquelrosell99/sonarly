import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

export type Profile = {
  name: string;
  email: string;
};

const profileState: { current: Profile } = {
  current: { name: 'Alex Rivera', email: 'alex.rivera@example.com' },
};

const profileKeys = { current: ['profile'] as const };
const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function useProfile() {
  return useQuery({
    queryKey: profileKeys.current,
    queryFn: async () => { await delay(60); return { ...profileState.current }; },
    staleTime: Infinity,
  });
}

export function useSaveProfile() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (next: Profile) => {
      await delay(550);
      profileState.current = { name: next.name.trim(), email: next.email.trim() };
      return { ...profileState.current };
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(profileKeys.current, saved);
    },
  });
}
