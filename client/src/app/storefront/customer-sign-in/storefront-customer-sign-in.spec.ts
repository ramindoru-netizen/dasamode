import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Storefront } from '../storefront';

afterEach(() => TestBed.resetTestingModule());

describe('storefront customer dialog', () => {
  it('checks the session when opened, removes the form on close and preserves basket controls', async () => {
    localStorage.removeItem('dasamode.guest-basket.v1');
    TestBed.configureTestingModule({
      imports: [Storefront],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    const fixture = TestBed.createComponent(Storefront);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/customer/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    await fixture.whenStable();
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    const dialog = root.querySelector('dialog')!;
    dialog.showModal = vi.fn();
    dialog.close = vi.fn(() => dialog.dispatchEvent(new Event('close')));
    const accountButton = root.querySelectorAll<HTMLButtonElement>('.site-actions button')[1];
    const basketButton = root.querySelector<HTMLButtonElement>('.basket-action')!;
    http.expectNone('/api/customer/auth/me');
    expect(root.querySelector('app-customer-sign-in')).toBeNull();

    accountButton.click();
    fixture.detectChanges();
    http.expectOne('/api/customer/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    fixture.detectChanges();
    expect(dialog.querySelector('#customer-email')).not.toBeNull();
    [...dialog.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Create an account')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('h2')?.textContent).toContain('Create an account');
    expect(dialog.querySelector('#register-email')).not.toBeNull();
    [...dialog.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Verify existing email')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('h2')?.textContent).toContain('Verify email');
    [...dialog.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Back to sign in')!.click();
    fixture.detectChanges();
    expect(dialog.querySelector('h2')?.textContent).toContain('Sign in');
    expect(dialog.querySelector('#customer-email')).not.toBeNull();

    dialog.querySelector<HTMLButtonElement>('.close-panel')!.click();
    fixture.detectChanges();
    expect(root.querySelector('app-customer-sign-in')).toBeNull();

    accountButton.click();
    fixture.detectChanges();
    http.expectOne('/api/customer/auth/me').flush({ id: 'customer-id', email: 'customer@example.com', emailConfirmed: true });
    fixture.detectChanges();
    expect(accountButton.textContent).toContain('customer');
    expect(accountButton.querySelector('.account-avatar')?.textContent).toBe('CU');
    expect(dialog.querySelector('h2')?.textContent).toContain('My account');
    dialog.querySelector<HTMLButtonElement>('.close-panel')!.click();
    fixture.detectChanges();

    basketButton.click();
    fixture.detectChanges();
    expect(dialog.textContent).toContain('Your shopping basket is empty.');
    http.verify();
  });
});

describe('customer header session', () => {
  it('restores the name on startup, clears it on session expiry, and updates after sign-out', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    try {
      localStorage.removeItem('dasamode.guest-basket.v1');
      TestBed.configureTestingModule({
        imports: [Storefront],
        providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
      });
      const fixture = TestBed.createComponent(Storefront);
      const http = TestBed.inject(HttpTestingController);
      const session = { id: 'customer-id', email: 'customer3@example.com', emailConfirmed: true };
      fixture.detectChanges();
      http.expectOne('/api/customer/auth/me').flush(session);
      await fixture.whenStable();
      fixture.detectChanges();
      const root: HTMLElement = fixture.nativeElement;
      const accountButton = root.querySelector<HTMLButtonElement>('.account-action')!;
      expect(accountButton.querySelector('.account-name')?.textContent).toBe('customer3');
      expect(accountButton.querySelector('.account-avatar')?.textContent).toBe('CU');
      expect(accountButton.textContent).not.toContain('@example.com');
      window.dispatchEvent(new Event('focus'));
      http.expectOne('/api/customer/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
      fixture.detectChanges();
      expect(accountButton.textContent).toContain('Sign in');
      expect(accountButton.querySelector('.account-avatar')).toBeNull();

      const dialog = root.querySelector('dialog')!;
      dialog.showModal = vi.fn();
      accountButton.click();
      fixture.detectChanges();
      http.expectOne('/api/customer/auth/me').flush(session);
      fixture.detectChanges();
      expect(accountButton.querySelector('.account-name')?.textContent).toBe('customer3');
      [...dialog.querySelectorAll('button')].find(button => button.textContent?.trim() === 'Sign out')!.click();
      http.expectOne('/api/customer/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
      fixture.detectChanges();
      expect(accountButton.textContent).toContain('Sign in');
      expect(accountButton.querySelector('.account-avatar')).toBeNull();
      http.verify();
    } finally {
      visibility.mockRestore();
    }
  });
});
