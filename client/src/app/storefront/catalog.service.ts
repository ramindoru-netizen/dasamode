import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, REQUEST_CONTEXT, TransferState, inject, makeStateKey } from '@angular/core';
import { of, tap } from 'rxjs';
import { environment } from '../environments/environment';

export interface CatalogCategory {
  readonly id: number;
  readonly name: string;
  readonly slug: string;
}

export interface CatalogVariant {
  readonly id: number;
  readonly price: number;
  readonly inStock: boolean;
  readonly availableQuantity: number;
  readonly color: { readonly id: number; readonly name: string; readonly hexCode: string | null } | null;
  readonly size: { readonly id: number; readonly label: string } | null;
}

export interface CatalogProduct {
  readonly id: number;
  readonly name: string;
  readonly slug: string;
  readonly category: CatalogCategory;
  readonly cover: { readonly url: string; readonly altText: string } | null;
  readonly variants: readonly CatalogVariant[];
}

export interface CatalogProductDetail extends CatalogProduct {
  readonly images: readonly { readonly url: string; readonly altText: string; readonly colorId: number | null }[];
  readonly explain1: string | null;
  readonly explain2: string | null;
  readonly description1: string | null;
  readonly description2: string | null;
}

interface CatalogPage {
  readonly items: readonly CatalogProduct[];
  readonly hasMore: boolean;
  readonly currency: string;
}

@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly http = inject(HttpClient);
  private readonly transferState = inject(TransferState);
  private readonly serverOrigin = (inject(REQUEST_CONTEXT, { optional: true }) as
    { catalogOrigin?: string } | null)?.catalogOrigin;

  getCategories() {
    return this.get<readonly CatalogCategory[]>('categories');
  }

  getProducts(search: string, category: string, offset: number, limit: number) {
    let params = new HttpParams().set('offset', offset).set('limit', limit);
    if (search) params = params.set('search', search);
    if (category) params = params.set('category', category);
    return this.get<CatalogPage>('products', params);
  }

  getVariant(productId: number, variantId: number) {
    return this.get<CatalogVariant>(`products/${productId}/variants/${variantId}`);
  }

  getProduct(slug: string) {
    return this.get<CatalogProductDetail>(`products/by-slug/${encodeURIComponent(slug)}`);
  }

  private get<T>(endpoint: string, params = new HttpParams()) {
    const path = `${environment.apiBaseUrl}/catalog/${endpoint}`;
    const key = makeStateKey<T | null>(`catalog:${path}?${params.toString()}`);
    const rendered = this.transferState.get(key, null);
    if (rendered !== null) {
      if (!this.serverOrigin) this.transferState.remove(key);
      return of(rendered);
    }

    const url = this.serverOrigin ? new URL(path, this.serverOrigin).href : path;
    return this.http.get<T>(url, { params, timeout: 5000, transferCache: false }).pipe(
      tap(response => {
        if (this.serverOrigin) this.transferState.set(key, response);
      }),
    );
  }
}

export function catalogVariantLabel(variant: CatalogVariant): string {
  const size = variant.size ? `Size ${variant.size.label}` : '';
  return [variant.color?.name, size].filter(Boolean).join(' / ') || 'Standard';
}
