import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Color {
  id: number;
  name: string;
  hexCode: string | null;
  isActive: boolean;
}

export interface UpdateColorRequest {
  name: string;
  hexCode: string | null;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class ColorsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/colors`;

  list() {
    return this.http.get<Color[]>(this.apiUrl);
  }

  create(name: string, hexCode: string | null) {
    return this.http.post<Color>(this.apiUrl, { name, hexCode });
  }

  update(id: number, request: UpdateColorRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



