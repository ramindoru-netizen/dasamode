import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Lookup { id: number; name: string; }
export interface Product {
  id: number; name: string; styleCode: string | null; slug: string; categoryId: number; categoryName: string; productTypeId: number; productTypeName: string; departmentId: number | null;
  sizeGroupId: number | null; garmentStyleId: number | null; patternId: number | null; materialId: number | null; closureTypeId: number | null; necklineCollarId: number | null; sleeveStyleId: number | null; seasonId: number | null; occasionId: number | null;
  explain1: string | null; explain2: string | null; description1: string | null; description2: string | null; status: number; createdAtUtc: string; updatedAtUtc: string;
}
export type ProductRequest = Omit<Product, 'id' | 'categoryName' | 'productTypeName' | 'createdAtUtc' | 'updatedAtUtc'>;
export type ProductSort = 'name' | 'styleCode' | 'category' | 'productType' | 'department' | 'status' | 'variants' | 'images';
export type ProductCompletion = 'all' | 'complete' | 'incomplete' | 'missingVariants' | 'missingImages' | 'missingBoth';

export interface ProductListQuery {
  search: string;
  completion: ProductCompletion;
  sortBy: ProductSort;
  descending: boolean;
  page: number;
  pageSize: number;
}

export interface ProductListNavigationState {
  productListQuery?: ProductListQuery;
}

export interface ProductListItem {
  product: Product;
  departmentName: string | null;
  variantCount: number;
  imageCount: number;
  sizeGroupName: string | null;
  sizedVariantCount: number;
}

export interface ProductPage {
  items: ProductListItem[];
  page: number;
  pageSize: number;
  totalCount: number;
}

@Injectable({ providedIn: 'root' })
export class ProductsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/products`;
  list() { return this.http.get<Product[]>(this.apiUrl); }
  listPage(query: ProductListQuery) {
    return this.http.get<ProductPage>(`${this.apiUrl}/page`, { params: { ...query } });
  }
  lookups() { return this.http.get<{ categories: Lookup[]; productTypes: Lookup[]; departments: Lookup[]; sizeGroups: Lookup[]; garmentStyles: Lookup[]; patterns: Lookup[]; materials: Lookup[]; closureTypes: Lookup[]; necklinesCollars: Lookup[]; sleeveStyles: Lookup[]; seasons: Lookup[]; occasions: Lookup[] }>(`${this.apiUrl}/lookups`); }
  create(request: ProductRequest) { return this.http.post<Product>(this.apiUrl, request); }
  update(id: number, request: ProductRequest) { return this.http.put<void>(`${this.apiUrl}/${id}`, request); }
  delete(id: number) { return this.http.delete<void>(`${this.apiUrl}/${id}`); }
}
