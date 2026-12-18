import { CurrencyPipe, DOCUMENT } from '@angular/common';
import { afterNextRender, ChangeDetectorRef, Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, finalize, forkJoin, map, of } from 'rxjs';
import { catalogVariantLabel, type CatalogVariant } from './catalog.service';
import { StorefrontBasket, type BasketItem } from './storefront-basket';

type Panel = 'search' | 'account' | 'basket' | 'about' | 'contact';

@Component({
  selector: 'app-storefront',
  imports: [CurrencyPipe, RouterLink, RouterLinkActive, RouterOutlet],
  providers: [StorefrontBasket],
  templateUrl: './storefront.html',
  styleUrls: ['./storefront.css', './storefront-panels.css'],
  host: {
    '(document:visibilitychange)': 'refreshOpenBasket()',
    '(window:focus)': 'refreshOpenBasket()',
  },
})
export class Storefront {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly panelDialog = viewChild<ElementRef<HTMLDialogElement>>('panelDialog');
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  protected readonly basket = inject(StorefrontBasket);
  protected readonly refreshingBasket = signal(false);
  protected readonly basketFeedback = signal('');
  protected readonly basketReview = signal<{ id: number; variant: CatalogVariant } | null>(null);
  protected readonly restoredReviews = signal<ReadonlyMap<number, CatalogVariant>>(new Map());
  protected readonly variantLabel = catalogVariantLabel;
  protected readonly panel = signal<Panel>('search');
  protected readonly titles: Record<Panel, string> = {
    search: 'Search products',
    account: 'Sign in',
    basket: 'Shopping basket',
    about: 'About DasaMode',
    contact: 'Contact',
  };

  constructor() {
    afterNextRender(() => {
      this.basket.restore();
      this.refreshBasket();
    });
  }

  protected acceptRestoredVariant(id: number): void {
    const variant = this.restoredReviews().get(id);
    if (!variant || !this.basket.quantityOf(id)) return;
    this.basket.acceptVariant(id, variant);
    this.clearRestoredReview(id);
  }

  private clearRestoredReview(id: number): void {
    this.restoredReviews.update(reviews => {
      const next = new Map(reviews);
      next.delete(id);
      return next;
    });
  }

  protected openPanel(dialog: HTMLDialogElement, panel: Panel): void {
    this.panel.set(panel);
    if (panel === 'basket') {
      this.basketReview.set(null);
    }
    this.changeDetector.detectChanges();
    dialog.showModal();
    if (panel === 'basket') this.refreshBasket();
  }

  protected refreshOpenBasket(): void {
    if (this.document.visibilityState === 'visible' && this.panel() === 'basket' &&
        this.panelDialog()?.nativeElement.open) {
      this.refreshBasket();
    }
  }

  protected removeBasketUnit(item: BasketItem, closeButton: HTMLButtonElement): void {
    this.basket.removeOne(item.id);
    if (this.basketReview()?.id === item.id) this.basketReview.set(null);
    this.basketFeedback.set('');
    if (item.quantity === 1) {
      this.clearRestoredReview(item.id);
      closeButton.focus();
    }
  }

  protected increaseBasketUnit(item: BasketItem): void {
    if (this.restoredReviews().has(item.id) || this.refreshingBasket() || this.basket.isChecking(item.id) || item.quantity >= item.availableQuantity) return;

    const review = this.basketReview();
    const reviewedVariant = review?.id === item.id ? review.variant : null;
    const expectedPrice = reviewedVariant?.price ?? item.unitPrice;
    const expectedOption = reviewedVariant ? catalogVariantLabel(reviewedVariant) : item.option;
    this.basketReview.set(null);
    this.basketFeedback.set('');

    this.basket.checkStock(item.product.id, item.id).pipe(
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: ({ variant, adjusted }) => {
        if (adjusted) {
          this.basketFeedback.set('We adjusted your basket to match current stock.');
        }
        const quantity = this.basket.quantityOf(item.id);
        if (!variant?.inStock || quantity === 0) return;
        if (quantity >= variant.availableQuantity) {
          this.basketFeedback.set(`Your basket already has all ${variant.availableQuantity} available for this option.`);
          return;
        }
        if (variant.price !== expectedPrice || catalogVariantLabel(variant) !== expectedOption) {
          this.basketReview.set({ id: item.id, variant });
          return;
        }
        this.basket.add(item.product, variant, item.currency);
      },
      error: () => this.basketFeedback.set('We couldn’t check stock. Please try again.'),
    });
  }

  private refreshBasket(): void {
    if (this.refreshingBasket()) return;

    const checks = this.basket.items().filter(item => !this.basket.isChecking(item.id))
      .map(item => this.basket.checkStock(item.product.id, item.id).pipe(
        map(({ adjusted, variant }) => {
          const current = this.basket.items().find(entry => entry.id === item.id);
          if (current && variant && (current.unitPrice !== variant.price ||
              current.option !== catalogVariantLabel(variant))) {
            this.restoredReviews.update(reviews => new Map(reviews).set(item.id, variant));
          } else {
            this.clearRestoredReview(item.id);
          }
          return { adjusted, failed: false };
        }),
        catchError(() => of({ adjusted: false, failed: true })),
      ));
    if (!checks.length) return;

    this.refreshingBasket.set(true);
    forkJoin(checks).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.refreshingBasket.set(false)),
    ).subscribe(results => {
      const adjusted = results.some(result => result.adjusted) ? 'We adjusted your basket to match current stock.' : '';
      const failed = results.some(result => result.failed) ? 'We couldn’t check stock for every item.' : '';
      if (adjusted || failed) this.basketFeedback.set([adjusted, failed].filter(Boolean).join(' '));
    });
  }

  protected currentSearch(): string {
    return this.router.parseUrl(this.router.url).queryParamMap.get('q') ?? '';
  }

  protected search(event: Event, dialog: HTMLDialogElement, input: HTMLInputElement): void {
    event.preventDefault();
    const q = input.value.trim();
    dialog.close();
    void this.router.navigate(['/products'], { queryParams: q ? { q } : {} });
  }
}
