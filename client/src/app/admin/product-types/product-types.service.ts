import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface ProductType { id: number; name: string; sortOrder: number; isActive: boolean; }
export interface ProductTypeRequest { name: string; sortOrder: number; isActive: boolean; }

@Injectable({ providedIn: 'root' })
export class ProductTypesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/product-types`;
  list() { return this.http.get<ProductType[]>(this.apiUrl); }
  create(request: ProductTypeRequest) { return this.http.post<ProductType>(this.apiUrl, request); }
  update(id: number, request: ProductTypeRequest) { return this.http.put<void>(`${this.apiUrl}/${id}`, request); }
  delete(id: number) { return this.http.delete<void>(`${this.apiUrl}/${id}`); }
}
