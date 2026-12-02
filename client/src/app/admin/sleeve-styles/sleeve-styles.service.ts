import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface SleeveStyle {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateSleeveStyleRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class SleeveStylesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/sleeve-styles`;

  list() {
    return this.http.get<SleeveStyle[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<SleeveStyle>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateSleeveStyleRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



