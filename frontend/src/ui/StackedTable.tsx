import type { ComponentProps } from 'react';
import { cx } from './cx';
import { Table } from './Data';
import { StackedColumnsProvider } from './StackedColumns';
import './stacked-table.css';

/** A `Table` whose rows become labelled cards on phones instead of scrolling
 *  sideways, so every column of a row stays in view. Give each `TableCell` a
 *  `data-label` with its column name; the first cell and an `actions` cell take
 *  the full card width, a `menu` cell sits in the card's top corner. Mark the cell that names the record
 *  (`heading` on `TableCell`) and the card shows it as its title, without a label. Do not set `minWidth`.
 *  A column whose header defines it (`title` on `TableHeaderCell` or `SortableHeaderCell`)
 *  has each card's label open the same definition (an `InfoTip`), so the definition is
 *  written once, in the header. One header row, a cell per column.
 *  `cards` lays the rows out as cards at any width, their label/value pairs in as many
 *  columns as fit: for a page that has measured its table too wide for its frame. */
export function StackedTable({ className, cards, ...rest }: Omit<ComponentProps<typeof Table>, 'minWidth'> & { cards?: boolean }) {
  return <StackedColumnsProvider cards={cards}><Table className={cx('ui-table--stack', cards && 'ui-table--cards', className)} {...rest} /></StackedColumnsProvider>;
}
