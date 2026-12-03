import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface NecklinesCollar {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateNecklinesCollarsRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class NecklinesCollarsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/necklines-collars`;

  list() {
  return this.http.get<NecklinesCollar[]>(this.apiUrl);
  }

  create(name: string) {
  return this.http.post<NecklinesCollar>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateNecklinesCollarsRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



