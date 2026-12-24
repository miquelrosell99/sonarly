import { Link } from '@/components/ui/kit/Link';

export function SectionHeader({ title, actionHref, actionLabel }: { title: string; actionHref?: string; actionLabel?: string }) {
  return (
    <div className="catalog-section-header">
      <h2 className="catalog-section-header__title">{title}</h2>
      {actionHref && actionLabel ? <Link href={actionHref} variant="inline">{actionLabel}</Link> : null}
    </div>
  );
}

