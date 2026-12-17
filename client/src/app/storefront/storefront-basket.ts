import { HttpErrorResponse } from '@angular/common/http';
import { computed, Injectable, inject, signal } from '@angular/core';
import { catchError, defer, finalize, map, of, throwError } from 'rxjs';
import { CatalogService, catalogVariantLabel, type CatalogProduct, type CatalogVariant } from './catalog.service';

type BasketProduct = Pick<CatalogProduct, 'id' | 'name' | 'cover'>;

export interface BasketItem {
  readonly id: number;
  readonly product: BasketProduct;
  readonly option: string;
  readonly unitPrice: number;
  readonly currency: string;
  readonly quantity: number;
  readonly availableQuantity: number;
}

@Injectable()
export class StorefrontBasket {
  private readonly api = inject(CatalogService);
  private readonly entries = signal<readonly BasketItem[]>([]);
  private readonly checking = signal<ReadonlySet<number>>(new Set());
  readonly items = this.entries.asReadonly();
  readonly quantity = computed(() => this.items().reduce((total, item) => total + item.quantity, 0));
  readonly currency = computed(() => this.items()[0]?.currency ?? 'CAD');
  readonly subtotal = computed(() =>
    this.items().reduce((total, item) => total + item.quantity * item.unitPrice, 0));

  quantityOf(id: number): number {
    return this.items().find(item => item.id === id)?.quantity ?? 0;
  }

  isChecking(id: number): boolean {
    return this.checking().has(id);
  }

  checkStock(productId: number, id: number) {
    return defer(() => {
      this.checking.update(ids => new Set(ids).add(id));
      return this.api.getVariant(productId, id).pipe(
        catchError((error: unknown) => error instanceof HttpErrorResponse && error.status === 404
          ? of(null)
          : throwError(() => error)),
        map(variant => ({ variant, adjusted: this.reconcileStock(id, variant?.availableQuantity ?? 0) })),
        finalize(() => this.checking.update(ids => {
          const remaining = new Set(ids);
          remaining.delete(id);
          return remaining;
        })),
      );
    });
  }

  add(product: BasketProduct, variant: CatalogVariant, currency: string): boolean {
    const quantity = this.quantityOf(variant.id);
    if (!variant.inStock || !(quantity < variant.availableQuantity)) return false;

    const entry: BasketItem = {
      id: variant.id,
      product: { id: product.id, name: product.name, cover: product.cover },
      option: catalogVariantLabel(variant),
      unitPrice: variant.price,
      currency,
      quantity: quantity + 1,
      availableQuantity: variant.availableQuantity,
    };
    this.entries.update(items => quantity > 0
      ? items.map(item => item.id === entry.id ? entry : item)
      : [...items, entry]);
    return true;
  }

  removeOne(id: number): void {
    this.entries.update(items => items.flatMap(item => {
      if (item.id !== id) return [item];
      return item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : [];
    }));
  }

  private reconcileStock(id: number, availableQuantity: number): boolean {
    const current = this.items().find(item => item.id === id);
    if (!current || current.availableQuantity === availableQuantity) return false;

    this.entries.update(items => items.flatMap(item => {
      if (item.id !== id) return [item];
      const quantity = Math.min(item.quantity, availableQuantity);
      return quantity > 0 ? [{ ...item, quantity, availableQuantity }] : [];
    }));
    return current.quantity > availableQuantity;
  }
}
