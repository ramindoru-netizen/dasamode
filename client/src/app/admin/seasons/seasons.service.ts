import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Season {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateSeasonRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class SeasonsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/seasons`;

  list() {
    return this.http.get<Season[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<Season>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateSeasonRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



