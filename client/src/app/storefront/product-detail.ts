import { CurrencyPipe, DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { CatalogService, catalogVariantLabel, type CatalogVariant } from './catalog.service';
import { StorefrontBasket } from './storefront-basket';

@Component({
  selector: 'app-product-detail',
  imports: [CurrencyPipe, RouterLink],
  templateUrl: './product-detail.html',
  styleUrl: './product-detail.css',
  host: {
    '(document:visibilitychange)': 'refresh()',
    '(window:focus)': 'refresh()',
  },
})
export class ProductDetail {
  private readonly route = inject(ActivatedRoute);
  private readonly api = inject(CatalogService);
  private readonly basket = inject(StorefrontBasket);
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly params = toSignal(this.route.paramMap, { requireSync: true });
  protected readonly query = toSignal(this.route.queryParamMap, { requireSync: true });
  protected readonly product = rxResource({
    params: () => this.params().get('slug') ?? '',
    stream: ({ params }) => this.api.getProduct(params),
  });
  protected readonly selectedId = signal<number | null>(null);
  protected readonly imageUrl = signal<string | null>(null);
  protected readonly failedImages = signal<ReadonlySet<string>>(new Set());
  protected readonly checking = signal(false);
  protected readonly notice = signal('');
  protected readonly needsConfirmation = signal(false);
  protected readonly variantLabel = catalogVariantLabel;
  protected readonly selected = computed(() => this.product.hasValue()
    ? this.product.value().variants.find(variant => variant.id === this.selectedId()) : undefined);
  protected readonly prices = computed(() => {
    if (!this.product.hasValue()) return [];
    const variants = this.product.value().variants;
    const available = variants.filter(variant => variant.inStock);
    return (available.length ? available : variants).map(variant => variant.price);
  });
  protected readonly minPrice = computed(() => Math.min(...this.prices()));
  protected readonly pricesVary = computed(() => this.prices().some(price => price !== this.prices()[0]));
  protected readonly mainImage = computed(() => {
    if (!this.product.hasValue()) return undefined;
    const images = this.product.value().images.filter(image => !this.failedImages().has(image.url));
    return images.find(image => image.url === this.imageUrl()) ?? images[0];
  });
  protected readonly isMissing = computed(() => {
    const error = this.product.error();
    return error instanceof HttpErrorResponse && error.status === 404;
  });

  protected refresh(): void {
    if (this.document.visibilityState === 'visible' && !this.checking() && !this.product.isLoading()) {
      this.product.reload();
    }
  }

  protected select(value: string): void {
    const id = Number(value);
    this.selectedId.set(id || null);
    this.notice.set('');
    this.needsConfirmation.set(false);
    const colorId = this.selected()?.color?.id;
    if (colorId && this.product.hasValue()) {
      const image = this.product.value().images.find(item => item.colorId === colorId);
      if (image) this.imageUrl.set(image.url);
    }
  }

  protected markImageFailed(url: string): void {
    this.failedImages.update(failed => new Set(failed).add(url));
  }

  protected add(event: Event): void {
    event.preventDefault();
    if (!this.product.hasValue()) return;
    const product = this.product.value();
    const displayed = this.selected();
    if (!displayed?.inStock || this.checking() || this.product.isLoading() ||
        this.basket.isChecking(displayed.id)) return;
    const slug = this.params().get('slug');
    this.checking.set(true);
    this.basket.checkStock(product.id, displayed.id).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.checking.set(false)),
    ).subscribe({
      next: ({ variant }) => {
        if (this.params().get('slug') !== slug || this.selectedId() !== displayed.id || !this.product.hasValue()) return;
        const latest = variant ?? { ...displayed, inStock: false, availableQuantity: 0 };
        if (!latest.inStock || this.basket.quantityOf(latest.id) >= latest.availableQuantity) {
          this.updateVariant(latest);
          this.notice.set(latest.inStock
            ? `Your basket already has all ${latest.availableQuantity} available for this option.`
            : 'This option is no longer available.');
          this.needsConfirmation.set(false);
          return;
        }
        if (latest.price !== displayed.price || this.variantLabel(latest) !== this.variantLabel(displayed) ||
            latest.color?.id !== displayed.color?.id || latest.size?.id !== displayed.size?.id) {
          this.updateVariant(latest);
          this.notice.set('The price or option changed. Review it before adding.');
          this.needsConfirmation.set(true);
          return;
        }
        if (this.basket.add(product, latest, 'CAD')) {
          this.notice.set(`${product.name}, ${this.variantLabel(latest)}, added to basket.`);
          this.needsConfirmation.set(false);
        }
      },
      error: () => this.notice.set('We couldn’t check the current price and stock. Please try again.'),
    });
  }

  private updateVariant(latest: CatalogVariant): void {
    if (!this.product.hasValue()) return;
    const product = this.product.value();
    this.product.set({ ...product, variants: product.variants.map(variant => variant.id === latest.id ? latest : variant) });
  }
}
