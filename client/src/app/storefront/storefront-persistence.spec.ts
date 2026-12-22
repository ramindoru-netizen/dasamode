import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogService } from './catalog.service';
import { BASKET_STORAGE_KEY } from './storefront-basket';
import { Storefront } from './storefront';

afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.removeItem(BASKET_STORAGE_KEY);
});

describe('restoring the storefront basket', () => {
  it('restores saved units, checks stock and lets the shopper accept a new price', async () => {
    localStorage.setItem(BASKET_STORAGE_KEY, JSON.stringify([{
      id: 10, product: { id: 1, name: 'Linen blouse', cover: null },
      option: 'Standard', unitPrice: 45, currency: 'CAD', quantity: 3, availableQuantity: 6,
    }]));
    const getVariant = vi.fn(() => of({
      id: 10, price: 50, availableQuantity: 2, inStock: true, color: null, size: null,
    }));
    TestBed.configureTestingModule({
      imports: [Storefront],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: CatalogService, useValue: { getVariant } }],
    });
    const fixture = TestBed.createComponent(Storefront);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController).expectOne('/api/customer/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(getVariant).toHaveBeenCalledWith(1, 10);
    expect(root.querySelector('.basket-count')?.textContent?.trim()).toBe('2');

    const dialog = root.querySelector('dialog')!;
    dialog.showModal = vi.fn();
    root.querySelector<HTMLButtonElement>('.basket-action')!.click();
    fixture.detectChanges();
    expect(dialog.textContent).toContain('Price or option changed');
    expect(dialog.textContent).toContain('Review changed items');
    const accept = [...dialog.querySelectorAll('button')].find(button =>
      button.textContent?.trim() === 'Accept change')!;
    accept.click();
    fixture.detectChanges();
    expect(dialog.textContent).not.toContain('Price or option changed');
    const saved = JSON.parse(localStorage.getItem(BASKET_STORAGE_KEY)!);
    expect(saved[0].quantity).toBe(2);
    expect(saved[0].unitPrice).toBe(50);
  });
});
