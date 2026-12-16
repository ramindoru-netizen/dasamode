import { CurrencyPipe } from '@angular/common';
import { ChangeDetectorRef, Component, inject, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { StorefrontBasket } from './storefront-basket';
import { storefrontImage } from './storefront-catalog';

type Panel = 'search' | 'account' | 'basket' | 'about' | 'contact';

@Component({
  selector: 'app-storefront',
  imports: [CurrencyPipe, RouterLink, RouterLinkActive, RouterOutlet],
  providers: [StorefrontBasket],
  templateUrl: './storefront.html',
  styleUrls: ['./storefront.css', './storefront-panels.css'],
})
export class Storefront {
  private readonly router = inject(Router);
  private readonly changeDetector = inject(ChangeDetectorRef);
  protected readonly basket = inject(StorefrontBasket);
  protected readonly image = storefrontImage;
  protected readonly panel = signal<Panel>('search');
  protected readonly titles: Record<Panel, string> = {
    search: 'Search products',
    account: 'Sign in',
    basket: 'Shopping basket',
    about: 'About DasaMode',
    contact: 'Contact',
  };

  protected openPanel(dialog: HTMLDialogElement, panel: Panel): void {
    this.panel.set(panel);
    this.changeDetector.detectChanges();
    dialog.showModal();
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
