import { cn } from '../../lib/cn.js';
import { CoverArt } from './CoverArt.js';

interface TrackCoverProps {
  coverArt?: string | null;
  albumCoverArt?: string | null;
  className?: string;
}

export function TrackCover({ coverArt, albumCoverArt, className }: TrackCoverProps) {
  return (
    <CoverArt
      coverArt={albumCoverArt ?? coverArt ?? undefined}
      alt=""
      iconSize={16}
      className={cn('h-10 w-10 shrink-0 rounded-item', className)}
    />
  );
}
