import { useState } from 'react';
import { getInitials } from '@/utils/initials';
import { cn } from '@/utils/cn';
import './Avatar.css';

export type AvatarProps = {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function Avatar({ name, src, size = 'md', className }: AvatarProps) {
  const [failed, setFailed] = useState(false);
  return (
    <span
      className={cn('kit-avatar', `kit-avatar--${size}`, className)}
      aria-hidden={name ? undefined : true}
    >
      {src && !failed ? (
        <img src={src} alt="" onError={() => setFailed(true)} />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </span>
  );
}
