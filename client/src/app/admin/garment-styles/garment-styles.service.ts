import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface GarmentStyle {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateGarmentStyleRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class GarmentStylesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/garment-styles`;

  list() {
    return this.http.get<GarmentStyle[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<GarmentStyle>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateGarmentStyleRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



