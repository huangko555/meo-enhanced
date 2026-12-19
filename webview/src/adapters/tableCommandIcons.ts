import {
  AlignCenter, AlignLeft, AlignRight, ArrowDown, ArrowDownWideNarrow, ArrowLeft, ArrowRight,
  ArrowUp, ArrowUpNarrowWide, Trash2, type IconNode
} from 'lucide';
import type { TableCommand } from '../application/tableCommand';

function insertIcon(degrees: number): IconNode {
  const transform = 'rotate(' + degrees + ' 12 12)';
  return [
    ['rect', { x: '13', y: '3', width: '8', height: '18', rx: '1.5', transform }],
    ['path', { d: 'M2 12H10M6 8V16', transform }]
  ];
}

export const tableCommandIcons: Record<TableCommand, IconNode> = {
  'insert-column-left': insertIcon(0), 'insert-column-right': insertIcon(180),
  'insert-row-above': insertIcon(90), 'insert-row-below': insertIcon(270),
  'move-column-left': ArrowLeft, 'move-column-right': ArrowRight,
  'move-row-up': ArrowUp, 'move-row-down': ArrowDown,
  'align-left': AlignLeft, 'align-center': AlignCenter, 'align-right': AlignRight,
  'sort-ascending': ArrowUpNarrowWide, 'sort-descending': ArrowDownWideNarrow,
  'delete-row': Trash2, 'delete-column': Trash2, 'delete-table': Trash2
};
