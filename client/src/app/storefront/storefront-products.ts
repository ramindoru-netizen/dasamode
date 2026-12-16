import { CurrencyPipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { StorefrontBasket } from './storefront-basket';
import { storefrontCategories, storefrontImage, storefrontProducts, type StorefrontProduct } from './storefront-catalog';

@Component({
  selector: 'app-storefront-products',
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './storefront-products.html',
  styleUrl: './storefront-products.css',
})
export class StorefrontProducts {
  private readonly route = inject(ActivatedRoute);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly basket = inject(StorefrontBasket);
  protected readonly categories = storefrontCategories;
  protected readonly image = storefrontImage;
  protected readonly lastAdded = signal('');
  protected readonly search = computed(() => (this.params().get('q') ?? '').trim().slice(0, 120));
  protected readonly category = computed(() =>
    this.categories.find(category => category.toLowerCase() === this.params().get('category')?.toLowerCase()));
  protected readonly results = computed(() => {
    const terms = this.search().toLowerCase().split(/\s+/).filter(Boolean);
    return storefrontProducts.filter(product => {
      const text = [product.name, product.styleCode, product.category, product.type].join(' ').toLowerCase();
      return (!this.category() || product.category === this.category()) && terms.every(term => text.includes(term));
    });
  });

  protected add(event: Event, product: StorefrontProduct, select: HTMLSelectElement): void {
    event.preventDefault();
    if (!product.sizes.includes(select.value)) return;
    this.basket.add(product, select.value);
    this.lastAdded.set(`${product.name}, size ${select.value}, added. Basket has ${this.basket.quantity()} ${this.basket.quantity() === 1 ? 'item' : 'items'}.`);
  }
}
