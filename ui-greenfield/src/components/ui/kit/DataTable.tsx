import type { ReactNode } from 'react';
import {
  Cell, Column, Row, Table, TableBody, TableHeader,
  type Selection, type SortDescriptor,
} from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Table.css';

export type TableSelection = Selection;
export type { SortDescriptor };

export type DataColumn = {
  id: string;
  label: string;
  allowsSorting?: boolean;
  isRowHeader?: boolean;
  align?: 'start' | 'end';
  className?: string;
};

export type DataRow = { id: string } & Record<string, ReactNode>;

export type DataTableProps = {
  label: string;
  columns: readonly DataColumn[];
  rows: readonly DataRow[];
  sortDescriptor?: SortDescriptor;
  onSortChange?: (sort: SortDescriptor) => void;
  selectionMode?: 'none' | 'multiple';
  selectedKeys?: Selection;
  onSelectionChange?: (keys: Selection) => void;
  className?: string;
}

export function DataTable({
  label, columns, rows, sortDescriptor, onSortChange, selectionMode = 'none', selectedKeys, onSelectionChange, className,
}: DataTableProps) {
  // React Aria Table contract: at least one Column must be isRowHeader.
  const normalizedColumns = columns.map((col, index) => ({
    ...col,
    isRowHeader: col.isRowHeader ?? index === 0,
  }));

  return (
    <div className={cn('kit-table-scroll', className)}>
      <Table
        className="kit-table"
        aria-label={label}
        sortDescriptor={sortDescriptor}
        onSortChange={onSortChange}
        selectionMode={selectionMode}
        selectedKeys={selectedKeys}
        onSelectionChange={onSelectionChange}
      >
        <TableHeader columns={normalizedColumns} className="kit-table__head">
          {(column) => (
            <Column
              id={column.id}
              allowsSorting={column.allowsSorting}
              isRowHeader={column.isRowHeader}
              className={cn('kit-table__th', column.align === 'end' && 'kit-table__cell--end', column.className)}
            >
              <span className="kit-table__th-label">{column.label}</span>
            </Column>
          )}
        </TableHeader>
        <TableBody items={rows} className="kit-table__body">
          {(row) => (
            <Row id={row.id} columns={normalizedColumns} className="kit-table__row">
              {(column) => (
                <Cell className={cn('kit-table__td', column.align === 'end' && 'kit-table__cell--end', column.className)}>
                  {row[column.id]}
                </Cell>
              )}
            </Row>
          )}
        </TableBody>
      </Table>
    </div>
  );
}
