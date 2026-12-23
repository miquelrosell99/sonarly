import { Button } from '../../components/ui/kit/Button.js';
import { Icon } from '../../components/ui/kit/Icon.js';
import { Dialog } from '../../components/ui/kit/Dialog.js';
import { formatBytes } from '../../lib/format.js';
import type { UploadSummary } from './UploadModal.js';

interface UploadResultsModalProps {
  open: boolean;
  onClose: () => void;
  summary: UploadSummary | null;
}

export function UploadResultsModal({ open, onClose, summary }: UploadResultsModalProps) {
  const footer = (
    <div className="flex justify-end">
      <Button onPress={onClose}>Close</Button>
    </div>
  );

  return (
    <Dialog   title="Upload complete" footer={footer} className="max-w-md" isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (onClose)(); } }} >
      <div className="space-y-4">
        <div className="flex items-center gap-2 text-success">
          <Icon name="check-circle-outline" size={20} />
          <span className="font-medium">Upload successful</span>
        </div>
        {summary && (
          <div className="rounded-item border border-outline bg-surface p-3 text-sm">
            <p className="text-on-surface">
              <span className="font-medium">{summary.fileCount}</span> file
              {summary.fileCount === 1 ? '' : 's'} uploaded
              {summary.libraryName && (
                <span> to <span className="font-medium">{summary.libraryName}</span></span>
              )}
            </p>
            <p className="text-on-surface-variant">Total size: {formatBytes(summary.totalSize)}</p>
          </div>
        )}
        <p className="text-sm text-on-surface-variant">
          Files will be processed and appear in the library shortly. Duplicates will be handled according to the selected strategy.
        </p>
      </div>
    </Dialog>
  );
}
