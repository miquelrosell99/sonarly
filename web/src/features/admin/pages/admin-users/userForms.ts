import type { User } from '../../../../types';

export const TRANSCODE_FORMATS: Array<NonNullable<User['transcodeFormat']>> = ['mp3', 'aac', 'opus'];
export type UserRole = 'user' | 'administrator';

export interface CreateForm {
  username: string;
  password: string;
  name: string;
  surname: string;
  email: string;
  role: UserRole;
  maxBitrateKbps: string;
  transcodeFormat: User['transcodeFormat'] | '';
  storageQuotaGb: string;
}

export interface EditForm {
  role: UserRole;
  name: string;
  surname: string;
  email: string;
  password: string;
  maxBitrateKbps: string;
  transcodeFormat: User['transcodeFormat'] | '';
  hideExplicit: boolean;
  blurExplicitTitles: boolean;
  blurExplicitCovers: boolean;
  storageQuotaGb: string;
}

export function parseBitrate(value: string): number | null | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return null;
  const n = parseInt(trimmed, 10);
  if (Number.isNaN(n)) return undefined;
  return n;
}

/** Empty string maps to 0 (disabled); non-negative finite numbers pass, else undefined. */
export function parseStorageQuota(value: string): number | undefined {
  const trimmed = value.trim();
  if (trimmed === '') return 0;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return undefined;
  return n;
}

/**
 * Estimated track count at 320 kbps MP3, assuming a 4-minute average track:
 * 320,000 bps / 8 = 40,000 B/s × 240 s = 9.6 MB per track; 1 GB = 10^9 bytes.
 */
export function estimateQuotaSongs(quotaGb: number): number {
  if (!(quotaGb > 0)) return 0;
  return Math.floor((quotaGb * 1_000_000_000) / 9_600_000);
}

export function roleFromUser(isAdmin: boolean): UserRole {
  return isAdmin ? 'administrator' : 'user';
}

export const emptyCreateForm: CreateForm = {
  username: '',
  password: '',
  name: '',
  surname: '',
  email: '',
  role: 'user',
  maxBitrateKbps: '',
  transcodeFormat: '',
  storageQuotaGb: '0',
};

export const emptyEditForm: EditForm = {
  role: 'user',
  name: '',
  surname: '',
  email: '',
  password: '',
  maxBitrateKbps: '',
  transcodeFormat: '',
  hideExplicit: false,
  blurExplicitTitles: false,
  blurExplicitCovers: false,
  storageQuotaGb: '0',
};

export function formatLabel(f?: User['transcodeFormat']) {
  return f?.toUpperCase() ?? 'Original';
}

export function formatRole(isAdmin: boolean) {
  return isAdmin ? 'Administrator' : 'User';
}
