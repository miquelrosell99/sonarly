import { useRef, useState } from 'react';
import type { User } from '../../../types';
import { Icon } from '../../../components/ui/kit/Icon.js';
import { Popover } from '../../../components/ui/kit/Popover.js';
import { ControlButton } from '../../player/PlayerControls.js';
import { QueueList } from './QueueList.js';

interface QueueModalProps {
  user: User;
}

export function QueueModal({ user }: QueueModalProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  return (
    <>
      <ControlButton
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        label="Queue"
        active={open}
      >
        <Icon name="playlist-music" size={18} />
      </ControlButton>
      <Popover
        isOpen={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        placement="top end"
        offset={8}
        aria-label="Queue"
        className="flex w-[min(20rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-popover bg-popover p-0 text-popover-foreground shadow-popover"
        style={{ maxHeight: '60vh' }}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-outline px-3 py-2">
          <span className="text-sm font-semibold text-on-surface">Queue</span>
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close queue"
            className="-m-2 inline-flex h-12 w-12 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          <QueueList user={user} showHeader={false} />
        </div>
      </Popover>
    </>
  );
}
