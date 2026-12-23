import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.js';
import { EntityHeader } from './EntityHeader.js';
import { PageState } from '../shell/PageState.js';
import { EntityDetailSkeleton } from '../shell/Skeletons.js';
import { type MetadataItem } from './MetadataBreadcrumb.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';

export interface EntityDetailProps {
  isLoading?: boolean;
  error?: string | null;
  notFound?: boolean;
  notFoundMessage?: string;
  documentTitle?: string | null;
  type: string;
  title?: React.ReactNode;
  cover?: ReactNode;
  metadata?: MetadataItem[];
  actions?: ReactNode;
  /** Favorite/rating-style row; see EntityHeader.secondaryActions. */
  secondaryActions?: ReactNode;
  headerChildren?: ReactNode;
  /**
   * Right-click menu for the header: receives the cover / title target and
   * returns it wrapped in the view's ItemContextMenu. Applied to both the
   * cover and the title so every dedicated view behaves the same.
   */
  renderHeaderContextMenu?: (target: React.ReactElement) => React.ReactElement;
  children?: ReactNode;
  className?: string;
  /** Retry action for the error state, rendered by PageState when provided. */
  onRetry?: () => void;
}

export function EntityDetail({
  isLoading,
  error,
  notFound,
  notFoundMessage,
  documentTitle,
  type,
  title,
  cover,
  metadata,
  actions,
  secondaryActions,
  headerChildren,
  renderHeaderContextMenu,
  children,
  className,
  onRetry,
}: EntityDetailProps) {
  useDocumentTitle(documentTitle);

  if (isLoading) {
    return <PageState loading loadingSkeleton={<EntityDetailSkeleton />}>{null}</PageState>;
  }

  if (error) {
    return <PageState error={error} onRetry={onRetry}>{null}</PageState>;
  }

  if (notFound || !title) {
    return <PageState isEmpty emptyMessage={notFoundMessage ?? `${type} not found.`}>{null}</PageState>;
  }

  const header = (
    <EntityHeader
      type={type}
      title={title}
      cover={cover}
      metadata={metadata}
      actions={actions}
      secondaryActions={secondaryActions}
      wrapContextTarget={renderHeaderContextMenu}
    >
      {headerChildren}
    </EntityHeader>
  );

  return (
    <div className={cn('flex flex-col gap-8', className)}>
      {header}
      {children}
    </div>
  );
}
