import { CurrencyPipe, DOCUMENT } from '@angular/common';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { CatalogService, catalogVariantLabel, type CatalogProduct, type CatalogVariant } from './catalog.service';
import { StorefrontBasket } from './storefront-basket';

const pageSize = 24;
const maxPage = Math.floor(2_147_483_647 / pageSize) + 1;

type BasketNotice =
  | { kind: 'price'; previousPrice: number }
  | { kind: 'option' | 'unavailable' | 'limit' | 'error' };

@Component({
  selector: 'app-storefront-products',
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './storefront-products.html',
  styleUrl: './storefront-products.css',
  host: {
    '(document:visibilitychange)': 'refreshOnReturn()',
    '(window:focus)': 'refreshOnReturn()',
  },
})
export class StorefrontProducts {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly queryParams = toSignal(this.route.queryParamMap, { requireSync: true });
  private readonly api = inject(CatalogService);
  private readonly basket = inject(StorefrontBasket);
  private readonly selectedIds = signal<Readonly<Record<number, number>>>({});
  protected readonly failedCovers = signal<ReadonlySet<string>>(new Set());
  protected readonly lastAdded = signal('');
  protected readonly variantLabel = catalogVariantLabel;
  protected readonly checkingProductId = signal<number | null>(null);
  protected readonly basketNotices = signal<Readonly<Partial<Record<number, BasketNotice>>>>({});

  protected readonly filters = computed(() => {
    const params = this.queryParams();
    const requestedPage = Number(params.get('page'));
    return {
      search: (params.get('q') ?? '').trim().slice(0, 120),
      category: (params.get('category') ?? '').trim().toLowerCase().slice(0, 100),
      page: Number.isInteger(requestedPage) && requestedPage > 0 && requestedPage <= maxPage
        ? requestedPage : 1,
    };
  }, {
    equal: (a, b) => a.search === b.search && a.category === b.category && a.page === b.page,
  });

  protected readonly catalog = rxResource({
    params: this.filters,
    stream: ({ params }) => forkJoin({
      categories: this.api.getCategories(),
      page: this.api.getProducts(params.search, params.category, (params.page - 1) * pageSize, pageSize),
    }),
  });

  protected readonly categoryName = computed(() => {
    if (!this.catalog.hasValue()) return '';
    const { categories, page } = this.catalog.value();
    return categories.find(category => category.slug === this.filters().category)?.name
      ?? (this.filters().category ? page.items[0]?.category.name : '');
  });

  protected readonly results = computed(() => {
    if (!this.catalog.hasValue()) return [];
    return this.catalog.value().page.items.map(product => {
      const available = product.variants.filter(variant => variant.inStock);
      const priced = available.length ? available : product.variants;
      const prices = priced.map(variant => variant.price);
      return {
        product,
        canAdd: available.length > 0,
        fromPrice: prices.length ? Math.min(...prices) : null,
        pricesVary: prices.some(price => price !== prices[0]),
      };
    });
  });

  protected selectedVariant(product: CatalogProduct) {
    return product.variants.find(variant => variant.id === this.selectedIds()[product.id]);
  }

  protected selectVariant(productId: number, value: string): void {
    this.selectedIds.update(ids => ({ ...ids, [productId]: Number(value) }));
    this.setBasketNotice(productId, undefined);
  }

  protected hideCover(url: string): void {
    this.failedCovers.update(covers => new Set(covers).add(url));
  }

  protected refreshOnReturn(): void {
    if (this.document.visibilityState === 'visible' && !this.catalog.isLoading() &&
        this.checkingProductId() === null) {
      this.catalog.reload();
    }
  }

  protected add(event: Event, product: CatalogProduct, currency: string): void {
    event.preventDefault();
    const variant = this.selectedVariant(product);
    if (!variant?.inStock || this.catalog.isLoading() || this.checkingProductId() !== null ||
        this.basket.isChecking(variant.id)) return;

    const filters = this.filters();
    const stillSelected = () => this.filters() === filters && this.selectedIds()[product.id] === variant.id;
    this.checkingProductId.set(product.id);
    this.basket.checkStock(product.id, variant.id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.checkingProductId.set(null)),
    ).subscribe({
      next: ({ variant: latest }) => {
        if (!stillSelected()) return;
        this.addCheckedVariant(product, variant, latest ?? { ...variant, inStock: false, availableQuantity: 0 }, currency);
      },
      error: () => {
        if (!stillSelected()) return;
        this.setBasketNotice(product.id, { kind: 'error' });
      },
    });
  }

  private addCheckedVariant(
    product: CatalogProduct, displayed: CatalogVariant, latest: CatalogVariant, currency: string,
  ): void {
    if (!latest.inStock || this.basket.quantityOf(latest.id) >= latest.availableQuantity) {
      this.updateVariant(product.id, latest);
      this.setBasketNotice(product.id, { kind: latest.inStock ? 'limit' : 'unavailable' });
      return;
    }

    const optionChanged = latest.color?.id !== displayed.color?.id ||
      latest.size?.id !== displayed.size?.id || this.variantLabel(latest) !== this.variantLabel(displayed);

    if (latest.price !== displayed.price || optionChanged) {
      this.updateVariant(product.id, latest);
      if (latest.price !== displayed.price) {
        this.setBasketNotice(product.id, { kind: 'price', previousPrice: displayed.price });
      } else {
        this.setBasketNotice(product.id, { kind: 'option' });
      }
      return;
    }

    if (!this.basket.add(product, latest, currency)) return;
    this.setBasketNotice(product.id, undefined);
    this.lastAdded.set(`${product.name}, ${this.variantLabel(latest)}, added to basket. Basket total items: ${this.basket.quantity()}.`);
  }

  private updateVariant(productId: number, latest: CatalogVariant): void {
    if (!this.catalog.hasValue()) return;
    const catalog = this.catalog.value();
    const items = catalog.page.items.map(product => product.id === productId
      ? { ...product, variants: product.variants.map(variant => variant.id === latest.id ? latest : variant) }
      : product);
    this.catalog.set({ ...catalog, page: { ...catalog.page, items } });
  }

  private setBasketNotice(productId: number, notice: BasketNotice | undefined): void {
    this.basketNotices.update(notices => ({ ...notices, [productId]: notice }));
  }
}
