import { Button } from './Button';
import { Icon } from './Icon';
import './Pagination.css';

export type PaginationProps = {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  label?: string;
};

const fmt = new Intl.NumberFormat('en-US');

export function Pagination({ page, totalPages, totalItems, onPageChange }: PaginationProps) {
  if (totalPages <= 1) return null;
  const safePage = Math.min(Math.max(1, page), totalPages);
  return (
    <nav className="kit-pagination" aria-label="Pagination">
      <Button variant="outline" size="sm" isDisabled={safePage <= 1} onPress={() => onPageChange(safePage - 1)} aria-label="Previous page">
        <Icon name="chevronLeft" size={16} />
        <span className="kit-pagination__btn-label">Previous</span>
      </Button>
      <span className="kit-pagination__status">
        Page <strong>{fmt.format(safePage)}</strong> of <strong>{fmt.format(totalPages)}</strong>
        <span className="kit-pagination__total"> · {fmt.format(totalItems)} items</span>
      </span>
      <Button variant="outline" size="sm" isDisabled={safePage >= totalPages} onPress={() => onPageChange(safePage + 1)} aria-label="Next page">
        <span className="kit-pagination__btn-label">Next</span>
        <Icon name="chevronRight" size={16} />
      </Button>
    </nav>
  );
}
