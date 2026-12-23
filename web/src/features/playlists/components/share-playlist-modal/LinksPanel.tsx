import { Button } from '../../../../components/ui/kit/Button.js';
import { Switch } from '../../../../components/ui/kit/Switch.js';
import { Icon } from '../../../../components/ui/kit/Icon.js';
import { Input } from '../../../../components/ui/kit/Input.js';
import { PageState } from '../../../shell/PageState.js';

export interface LinksPanelProps {
  shareUrl: string | null;
  shareDownload: boolean | undefined;
  busy: boolean;
  copied: boolean;
  onCopy: () => void;
  onToggleDownload: (next: boolean) => void;
  onGenerate: () => void;
  onRevoke: () => void;
}

export function LinksPanel({
  shareUrl,
  shareDownload,
  busy,
  copied,
  onCopy,
  onToggleDownload,
  onGenerate,
  onRevoke,
}: LinksPanelProps) {
  return (
    <div className="space-y-4">
      <p className="text-xs text-on-surface-variant">
        Anyone with the link can view this playlist, even without an account.
      </p>
      {shareUrl ? (
        <>
          <div className="flex items-center gap-2">
            <Input
              readOnly
              variant="boxed"
              value={shareUrl}
              aria-label="Share link"
              onFocus={(e) => e.target.select()}
              className="min-w-0 flex-1 font-mono text-xs"
            />
            <Button variant="ghost" onPress={onCopy} className="shrink-0">
              <Icon name={copied ? 'check' : 'content-copy'} size={16} className="mr-1.5" />
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <div className="rounded-item border border-outline bg-surface px-3 py-1">
            <Switch
              id="share-playlist-allow-download"
              label="Allow download"
              description="Anyone with the link can download the playlist's tracks (ZIP packs and single files)."
              isSelected={shareDownload === true}
              isDisabled={busy}
              onChange={(checked) => void onToggleDownload(checked)}
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" onPress={onGenerate} isDisabled={busy} >
              <Icon name="refresh" size={16} className="mr-1.5" />
              Regenerate
            </Button>
            <Button variant="danger" onPress={onRevoke} isDisabled={busy} >
              <Icon name="link-variant-off" size={16} className="mr-1.5" />
              Revoke
            </Button>
          </div>
        </>
      ) : (
        <>
          <PageState isEmpty emptyMessage="No share link yet." emptyIcon="link-variant-off">
            {null}
          </PageState>
          <Button onPress={onGenerate} isDisabled={busy} className="min-h-12 w-full">
            <Icon name="link-variant" size={16} className="mr-1.5" />
            Generate link
          </Button>
        </>
      )}
    </div>
  );
}
