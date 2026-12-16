import { Component, input, output } from '@angular/core';

export function paginateCatalog<T>(items: readonly T[], requestedPage: number, pageSize: number) {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.max(1, Math.min(requestedPage, pageCount));
  const offset = (page - 1) * pageSize;

  return {
    items: items.slice(offset, offset + pageSize),
    total, page, pageSize, pageCount,
    first: total ? offset + 1 : 0,
    last: Math.min(offset + pageSize, total),
  };
}

@Component({
  selector: 'app-catalog-pagination',
  standalone: true,
  templateUrl: './catalog-pagination.html',
  styleUrl: './catalog-pagination.css',
})
export class CatalogPagination {
  readonly result = input.required<ReturnType<typeof paginateCatalog<unknown>>>();
  readonly pageSizes = input.required<readonly number[]>();
  readonly sizeLabel = input('Rows per page');
  readonly disabled = input(false);
  readonly pageChange = output<number>();
  readonly pageSizeChange = output<number>();
}
