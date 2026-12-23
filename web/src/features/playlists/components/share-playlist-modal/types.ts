import type { IconName } from '../../../../components/ui/kit/Icon.js';
export interface LookupUser {
  id: string;
  username: string;
  name: string | null;
}

export type ShareTab = 'members' | 'links';

export const SHARE_TABS: { key: ShareTab; label: string; icon: IconName }[] = [
  { key: 'members', label: 'Members', icon: 'account-multiple-outline' },
  { key: 'links', label: 'Share links', icon: 'link-variant' },
];
