import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Lookup { id: number; name: string; }
export interface VariantProductLookup extends Lookup { styleCode?: string | null; sizeGroupId: number | null; }
export interface SizeOptionLookup { id: number; name: string; sizeGroupId: number; sizeGroupName: string; }
export interface ProductVariant {
  id: number;
  productId: number;
  productName: string;
  colorId: number | null;
  colorName: string;
  sizeOptionId: number | null;
  sizeOptionName: string;
  sku: string;
  price: number;
  stockQuantity: number;
  isActive: boolean;
}
export interface ProductVariantRequest {
  productId: number;
  colorId: number | null;
  sizeOptionId: number | null;
  sku: string;
  price: number;
  stockQuantity: number;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class ProductVariantsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/product-variants`;

  list() { return this.http.get<ProductVariant[]>(this.apiUrl); }
  lookups() { return this.http.get<{ products: VariantProductLookup[]; colors: Lookup[]; sizeOptions: SizeOptionLookup[] }>(`${this.apiUrl}/lookups`); }
  create(request: ProductVariantRequest) { return this.http.post<ProductVariant>(this.apiUrl, request); }
  update(id: number, request: ProductVariantRequest) { return this.http.put<void>(`${this.apiUrl}/${id}`, request); }
  delete(id: number) { return this.http.delete<void>(`${this.apiUrl}/${id}`); }
}
