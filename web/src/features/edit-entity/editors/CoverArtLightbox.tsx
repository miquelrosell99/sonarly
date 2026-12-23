import { Icon } from '../../../components/ui/kit/Icon.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Dialog } from '../../../components/ui/kit/Dialog.js';

export function CoverArtLightbox({
  coverArt,
  alt,
  onClose,
}: {
  coverArt?: string;
  alt: string;
  onClose: () => void;
}) {
  return (
    <Dialog
      isOpen
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
      title=""
      variant="bare"
      aria-label="Cover art preview"
      isDismissable
      backdropClassName="items-center justify-center bg-black/80 p-4"
      className="flex h-auto w-auto items-center justify-center bg-transparent"
    >
      <Button
        variant="ghost"
        size="icon"
        onPress={onClose}
        aria-label="Close preview"
        autoFocus
        className="absolute right-4 top-4 rounded-full bg-surface/80 text-on-surface hover:bg-surface-container-high"
      >
        <Icon name="close" size={24} />
      </Button>
      <div className="max-h-[85vh] max-w-[85vw]">
        {coverArt ? (
          <img
            src={`/api/cover-art/${coverArt}`}
            alt={alt}
            className="max-h-[85vh] max-w-[85vw] rounded-popover object-contain shadow-modal"
          />
        ) : (
          <div className="flex h-64 w-64 items-center justify-center rounded-popover bg-surface shadow-modal">
            <Icon name="album" size={64} className="text-on-surface-variant" />
          </div>
        )}
      </div>
    </Dialog>
  );
}
