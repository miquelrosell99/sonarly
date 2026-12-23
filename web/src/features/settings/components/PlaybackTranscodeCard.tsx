import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../lib/api.js';
import { notify } from '../../../contexts/NotificationContext.js';
import type { User } from '../../../types';
import { Button } from '../../../components/ui/kit/Button.js';
import { Input } from '../../../components/ui/kit/Input.js';
import { Label } from '../../../components/ui/kit/Label.js';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../../components/ui/select.js';
import { SettingsCard } from './SettingsCard.js';

type FormatChoice = 'default' | 'mp3' | 'aac' | 'opus';

export function PlaybackTranscodeCard() {
  const queryClient = useQueryClient();
  const { data: user, isLoading, isError, error } = useQuery({
    queryKey: ['me'],
    queryFn: async () => {
      const res = await api<{ user: User }>('/me');
      return res.user;
    },
  });

  const [format, setFormat] = useState<FormatChoice>('default');
  const [bitrate, setBitrate] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!user) return;
    setFormat(user.transcodeFormat ?? 'default');
    setBitrate(user.maxBitrateKbps != null ? String(user.maxBitrateKbps) : '');
  }, [user?.maxBitrateKbps, user?.transcodeFormat]);

  const patchMutation = useMutation({
    mutationFn: (payload: { transcodeFormat: string | null; maxBitrateKbps: number | null }) =>
      api<{ user: User }>('/me/playback', {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }),
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSaved(false);
    const trimmedBitrate = bitrate.trim();
    let maxBitrateKbps: number | null = null;
    if (trimmedBitrate !== '') {
      const parsed = Number(trimmedBitrate);
      if (!Number.isInteger(parsed) || parsed < 64 || parsed > 320) {
        setFormError('Bitrate must be a whole number between 64 and 320 kbps, or blank for default.');
        return;
      }
      maxBitrateKbps = parsed;
    }
    try {
      await patchMutation.mutateAsync({
        transcodeFormat: format === 'default' ? null : format,
        maxBitrateKbps,
      });
      await queryClient.invalidateQueries({ queryKey: ['me'] });
      setSaved(true);
      notify('Playback settings saved.', 'success');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save playback settings');
    }
  };

  return (
    <SettingsCard
      icon="tune"
      title="Streaming quality"
      description="Transcode format and maximum bitrate for your streams."
    >
      <form onSubmit={handleSubmit} className="@container space-y-6" noValidate>
        <p className="text-sm text-on-surface-variant">
          Applies to your account on this and other browsers. Your bitrate is a hard ceiling — clients asking
          for a lower bitrate get theirs; clients asking for a higher bitrate are capped here.
        </p>
        {isLoading && <p className="text-sm text-on-surface-variant" role="status">Loading playback settings…</p>}
        {isError && (
          <p className="text-sm text-error" role="alert">
            {error instanceof Error ? error.message : 'Failed to load playback settings'}
          </p>
        )}
        <div className="grid grid-cols-1 gap-6 @md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="transcode-format-select" className="text-on-surface">Transcode format</Label>
            <Select
              value={format}
              onValueChange={(value) => {
                setFormat(value as FormatChoice);
                setSaved(false);
              }}
              disabled={isLoading || patchMutation.isPending}
            >
              <SelectTrigger id="transcode-format-select" className="h-12">
                <SelectValue placeholder="Server default" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="default" className="min-h-12">Server default</SelectItem>
                <SelectItem value="mp3" className="min-h-12">MP3</SelectItem>
                <SelectItem value="aac" className="min-h-12">AAC</SelectItem>
                <SelectItem value="opus" className="min-h-12">Opus</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="max-bitrate-kbps" className="text-on-surface">Max bitrate (kbps)</Label>
            <Input
              id="max-bitrate-kbps"
              variant="boxed"
              type="number"
              min={64}
              max={320}
              step={1}
              inputMode="numeric"
              placeholder="Default"
              value={bitrate}
              onChange={(e) => {
                setBitrate(e.target.value);
                setFormError(null);
                setSaved(false);
              }}
              disabled={isLoading || patchMutation.isPending}
              className="h-12"
            />
            <p className="text-xs text-on-surface-variant">64–320 kbps, or blank for server default.</p>
          </div>
        </div>

        {formError && <p className="text-sm text-error" role="alert">{formError}</p>}
        {saved && <p className="text-sm text-on-surface" role="status">Playback settings saved.</p>}

        <Button type="submit" isPending={patchMutation.isPending} isDisabled={isLoading}>
          Save streaming quality
        </Button>
      </form>
    </SettingsCard>
  );
}
