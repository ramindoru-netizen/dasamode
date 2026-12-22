import { CurrencyPipe, DOCUMENT } from '@angular/common';
import { afterNextRender, ChangeDetectorRef, Component, computed, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { catchError, finalize, forkJoin, interval, map, of, Subscription, timeout } from 'rxjs';
import { catalogVariantLabel, type CatalogVariant } from './catalog.service';
import { StorefrontBasket, type BasketItem } from './storefront-basket';
import { CustomerSignIn } from './customer-sign-in/customer-sign-in';
import { CustomerAuthService, type CustomerSession } from './customer-sign-in/customer-auth.service';

type Panel = 'search' | 'account' | 'basket' | 'about' | 'contact';

@Component({
  selector: 'app-storefront',
  imports: [CurrencyPipe, RouterLink, RouterLinkActive, RouterOutlet, CustomerSignIn],
  providers: [StorefrontBasket, CustomerAuthService],
  templateUrl: './storefront.html',
  styleUrls: ['./storefront.css', './storefront-panels.css'],
  host: {
    '(document:visibilitychange)': 'refreshStorefront()',
    '(window:focus)': 'refreshStorefront()',
  },
})
export class Storefront {
  private readonly document = inject(DOCUMENT);
  private readonly destroyRef = inject(DestroyRef);
  private readonly panelDialog = viewChild<ElementRef<HTMLDialogElement>>('panelDialog');
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  private readonly customerApi = inject(CustomerAuthService);
  private sessionCheck?: Subscription;
  protected readonly basket = inject(StorefrontBasket);
  protected readonly refreshingBasket = signal(false);
  protected readonly basketFeedback = signal('');
  protected readonly basketReview = signal<{ id: number; variant: CatalogVariant } | null>(null);
  protected readonly restoredReviews = signal<ReadonlyMap<number, CatalogVariant>>(new Map());
  protected readonly variantLabel = catalogVariantLabel;
  protected readonly panel = signal<Panel>('search');
  protected readonly accountOpen = signal(false);
  protected readonly customerSession = signal<CustomerSession | null>(null);
  protected readonly customerName = computed(() => this.customerSession()?.email.split('@')[0] || 'Account');
  protected readonly customerInitials = computed(() => Array.from(this.customerName()).slice(0, 2).join('').toUpperCase());
  protected readonly customerSignIn = viewChild(CustomerSignIn);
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
      this.refreshCustomerSession();
      interval(60_000).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => {
        if (this.customerSession() && this.document.visibilityState === 'visible') this.refreshCustomerSession();
      });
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
    if (panel === 'account') this.sessionCheck?.unsubscribe();
    this.panel.set(panel);
    this.accountOpen.set(panel === 'account');
    if (panel === 'basket') {
      this.basketReview.set(null);
    }
    this.changeDetector.detectChanges();
    dialog.showModal();
    if (panel === 'basket') this.refreshBasket();
  }

  protected dismissPanel(dialog: HTMLDialogElement): void {
    if (this.customerSignIn()?.busy()) return;
    dialog.close();
  }

  protected preventBusyAccountClose(event: Event): void {
    if (this.customerSignIn()?.busy()) event.preventDefault();
  }

  protected refreshStorefront(): void {
    if (this.document.visibilityState !== 'visible') return;
    this.refreshOpenBasket();
    this.refreshCustomerSession();
  }

  private refreshCustomerSession(): void {
    if (this.accountOpen()) {
      this.customerSignIn()?.refreshSignedInSession();
      return;
    }
    if (this.sessionCheck && !this.sessionCheck.closed) return;
    this.sessionCheck = this.customerApi.me().pipe(
      timeout(15_000),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      next: session => this.customerSession.set(session),
      // The server is the authority; do not retain a name on a failed or expired session.
      error: () => this.customerSession.set(null),
    });
  }

  protected updateCustomerSession(session: CustomerSession | null): void {
    this.sessionCheck?.unsubscribe();
    this.customerSession.set(session);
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
