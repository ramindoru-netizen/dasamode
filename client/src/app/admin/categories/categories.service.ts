import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Category { id: number; name: string; slug: string; parentCategoryId: number | null; parentCategoryName: string | null; sortOrder: number; isActive: boolean; }
export interface CategoryRequest { name: string; slug: string; parentCategoryId: number | null; sortOrder: number; isActive: boolean; }

@Injectable({ providedIn: 'root' })
export class CategoriesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/categories`;
  list() { return this.http.get<Category[]>(this.apiUrl); }
  create(request: CategoryRequest) { return this.http.post<Category>(this.apiUrl, request); }
  update(id: number, request: CategoryRequest) { return this.http.put<void>(`${this.apiUrl}/${id}`, request); }
  delete(id: number) { return this.http.delete<void>(`${this.apiUrl}/${id}`); }
}
