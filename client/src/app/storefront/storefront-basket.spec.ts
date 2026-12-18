import { HttpErrorResponse } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogService, type CatalogVariant } from './catalog.service';
import { BASKET_STORAGE_KEY, StorefrontBasket } from './storefront-basket';

const product = { id: 1, name: 'Linen blouse', cover: null };
const variant: CatalogVariant = {
  id: 10, price: 45, availableQuantity: 6, inStock: true, color: null, size: null,
};

function setup(storage: Storage, platform = 'browser') {
  const api = { getVariant: vi.fn(() => of(variant)) };
  TestBed.configureTestingModule({
    providers: [
      StorefrontBasket,
      { provide: CatalogService, useValue: api },
      { provide: PLATFORM_ID, useValue: platform },
      { provide: DOCUMENT, useValue: { defaultView: { localStorage: storage } } },
    ],
  });
  const basket = TestBed.inject(StorefrontBasket);
  basket.restore();
  return { basket, api };
}

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear: () => map.clear(),
    getItem: key => map.get(key) ?? null,
    key: index => [...map.keys()][index] ?? null,
    removeItem: key => { map.delete(key); },
    setItem: (key, value) => { map.set(key, value); },
  };
}

afterEach(() => TestBed.resetTestingModule());

describe('guest basket persistence', () => {
  it('restores quantity and subtotal in a new service instance', () => {
    const storage = memoryStorage();
    const { basket } = setup(storage);
    basket.add(product, variant, 'CAD');
    basket.add(product, variant, 'CAD');
    TestBed.resetTestingModule();
    const restored = setup(storage).basket;
    expect(restored.quantity()).toBe(2);
    expect(restored.subtotal()).toBe(90);
    restored.removeOne(10);
    expect(JSON.parse(storage.getItem(BASKET_STORAGE_KEY)!)[0].quantity).toBe(1);
    restored.removeOne(10);
    expect(storage.getItem(BASKET_STORAGE_KEY)).toBeNull();
  });

  it('persists stock reductions and removes unavailable items', () => {
    const storage = memoryStorage();
    const { basket, api } = setup(storage);
    for (let i = 0; i < 4; i++) basket.add(product, variant, 'CAD');
    api.getVariant.mockReturnValueOnce(of({ ...variant, availableQuantity: 2 }));
    basket.checkStock(1, 10).subscribe();
    expect(basket.quantity()).toBe(2);
    expect(JSON.parse(storage.getItem(BASKET_STORAGE_KEY)!)[0].quantity).toBe(2);
    api.getVariant.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 404 })));
    basket.checkStock(1, 10).subscribe();
    expect(basket.quantity()).toBe(0);
    expect(storage.getItem(BASKET_STORAGE_KEY)).toBeNull();
  });

  it('keeps items when the stock API fails temporarily', () => {
    const storage = memoryStorage();
    const { basket, api } = setup(storage);
    basket.add(product, variant, 'CAD');
    const before = storage.getItem(BASKET_STORAGE_KEY);
    api.getVariant.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 503 })));
    basket.checkStock(1, 10).subscribe({ error: () => undefined });
    expect(basket.quantity()).toBe(1);
    expect(storage.getItem(BASKET_STORAGE_KEY)).toBe(before);
  });

  it('saves a confirmed price without changing quantity', () => {
    const storage = memoryStorage();
    const { basket } = setup(storage);
    basket.add(product, variant, 'CAD');
    basket.acceptVariant(10, { ...variant, price: 50 });
    expect(basket.quantity()).toBe(1);
    expect(basket.subtotal()).toBe(50);
    expect(JSON.parse(storage.getItem(BASKET_STORAGE_KEY)!)[0].unitPrice).toBe(50);
  });

  it('ignores malformed data and keeps the basket usable', () => {
    const storage = memoryStorage();
    storage.setItem(BASKET_STORAGE_KEY, '{bad json');
    const { basket } = setup(storage);
    expect(basket.quantity()).toBe(0);
    expect(basket.add(product, variant, 'CAD')).toBe(true);
    expect(basket.quantity()).toBe(1);
  });

  it('preserves in-memory shopping when storage writes fail', () => {
    const storage = memoryStorage();
    storage.setItem = () => { throw new Error('Storage unavailable'); };
    const { basket } = setup(storage);
    expect(basket.add(product, variant, 'CAD')).toBe(true);
    expect(basket.quantity()).toBe(1);
    expect(basket.persistenceFailed()).toBe(true);
  });

  it('does not read or write browser storage on the server', () => {
    const storage = memoryStorage();
    const get = vi.spyOn(storage, 'getItem');
    const set = vi.spyOn(storage, 'setItem');
    const { basket } = setup(storage, 'server');
    basket.add(product, variant, 'CAD');
    expect(get).not.toHaveBeenCalled();
    expect(set).not.toHaveBeenCalled();
  });
});
