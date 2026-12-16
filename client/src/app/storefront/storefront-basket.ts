import { computed, Injectable, signal } from '@angular/core';
import type { StorefrontProduct } from './storefront-catalog';

interface BasketItem {
  readonly id: string;
  readonly product: StorefrontProduct;
  readonly size: string;
  readonly quantity: number;
}

@Injectable()
export class StorefrontBasket {
  private readonly entries = signal<readonly BasketItem[]>([]);
  readonly items = this.entries.asReadonly();
  readonly quantity = computed(() => this.items().reduce((total, item) => total + item.quantity, 0));
  readonly subtotal = computed(() =>
    this.items().reduce((total, item) => total + item.quantity * item.product.price, 0));

  add(product: StorefrontProduct, size: string): void {
    if (!product.sizes.includes(size)) return;

    const id = `${product.styleCode}-${size}`;
    this.entries.update(items => items.some(item => item.id === id)
      ? items.map(item => item.id === id ? { ...item, quantity: item.quantity + 1 } : item)
      : [...items, { id, product, size, quantity: 1 }]);
  }

  remove(id: string): void {
    this.entries.update(items => items.filter(item => item.id !== id));
  }
}
