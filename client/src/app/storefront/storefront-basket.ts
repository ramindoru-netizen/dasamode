import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { computed, Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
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

// Only non-sensitive basket data is stored here. Prices and stock are never authoritative.
export const BASKET_STORAGE_KEY = 'dasamode.guest-basket.v1';

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function decodeBasket(raw: string): BasketItem[] {
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed)) return [];
  const items: BasketItem[] = [];
  const seen = new Set<number>();
  for (const value of parsed) {
    if (!value || typeof value !== 'object') continue;
    const { id, product, option, unitPrice, currency, quantity, availableQuantity } = value;
    if (!isPositiveInteger(id) || seen.has(id) ||
        !product || typeof product !== 'object' || !isPositiveInteger(product.id) ||
        typeof product.name !== 'string' || typeof option !== 'string' || currency !== 'CAD' ||
        typeof unitPrice !== 'number' || !Number.isFinite(unitPrice) || unitPrice < 0 ||
        !isPositiveInteger(quantity) || !isPositiveInteger(availableQuantity)) continue;
    const cover = product.cover;
    const validCover = cover && typeof cover.url === 'string' &&
      /^\/api\/catalog\/products\/\d+\/images\/\d+\/content$/.test(cover.url) &&
      typeof cover.altText === 'string'
      ? { url: cover.url, altText: cover.altText } : null;
    seen.add(id);
    items.push({
      id, product: { id: product.id, name: product.name, cover: validCover },
      option, unitPrice, currency, quantity, availableQuantity,
    });
  }
  return items;
}

@Injectable()
export class StorefrontBasket {
  private readonly document = inject(DOCUMENT);
  private readonly platformId = inject(PLATFORM_ID);
  private storage: Storage | null = null;
  private restored = false;
  private readonly persistenceError = signal(false);
  readonly persistenceFailed = this.persistenceError.asReadonly();
  private readonly api = inject(CatalogService);
  private readonly entries = signal<readonly BasketItem[]>([]);
  private readonly checking = signal<ReadonlySet<number>>(new Set());
  readonly items = this.entries.asReadonly();
  readonly quantity = computed(() => this.items().reduce((total, item) => total + item.quantity, 0));
  readonly currency = computed(() => this.items()[0]?.currency ?? 'CAD');
  readonly subtotal = computed(() =>
    this.items().reduce((total, item) => total + item.quantity * item.unitPrice, 0));

  // Called after the browser's first render, not during server-side rendering.
  restore(): void {
    if (this.restored || !isPlatformBrowser(this.platformId)) return;
    this.restored = true;
    try {
      this.storage = this.document.defaultView?.localStorage ?? null;
      if (!this.storage) {
        this.persistenceError.set(true);
        return;
      }
      const raw = this.storage.getItem(BASKET_STORAGE_KEY);
      if (raw !== null) {
        try {
          this.entries.set(decodeBasket(raw));
        } catch {
          // Invalid or outdated saved data must not prevent shopping.
          this.entries.set([]);
        }
      }
    } catch {
      this.persistenceError.set(true);
    }
  }

  private updateEntries(update: (items: readonly BasketItem[]) => readonly BasketItem[]): void {
    this.entries.update(update);
    if (!this.storage) return;
    try {
      if (this.items().length) {
        this.storage.setItem(BASKET_STORAGE_KEY, JSON.stringify(this.items()));
      } else {
        this.storage.removeItem(BASKET_STORAGE_KEY);
      }
      this.persistenceError.set(false);
    } catch {
      // Keep the in-memory basket usable if storage is unavailable or full.
      this.persistenceError.set(true);
    }
  }

  acceptVariant(id: number, variant: CatalogVariant): void {
    if (variant.id !== id || !variant.inStock) return;
    this.updateEntries(items => items.map(item => item.id === id
      ? { ...item, unitPrice: variant.price, option: catalogVariantLabel(variant) }
      : item));
  }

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
        map(variant => ({ variant, adjusted: this.reconcileStock(id, variant?.inStock ? variant.availableQuantity : 0) })),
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
    this.updateEntries(items => quantity > 0
      ? items.map(item => item.id === entry.id ? entry : item)
      : [...items, entry]);
    return true;
  }

  removeOne(id: number): void {
    this.updateEntries(items => items.flatMap(item => {
      if (item.id !== id) return [item];
      return item.quantity > 1 ? [{ ...item, quantity: item.quantity - 1 }] : [];
    }));
  }

  private reconcileStock(id: number, availableQuantity: number): boolean {
    const current = this.items().find(item => item.id === id);
    if (!current || (current.availableQuantity === availableQuantity && current.quantity <= availableQuantity)) return false;

    this.updateEntries(items => items.flatMap(item => {
      if (item.id !== id) return [item];
      const quantity = Math.min(item.quantity, availableQuantity);
      return quantity > 0 ? [{ ...item, quantity, availableQuantity }] : [];
    }));
    return current.quantity > availableQuantity;
  }
}
