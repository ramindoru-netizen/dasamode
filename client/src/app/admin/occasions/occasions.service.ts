import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Occasion {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateOccasionRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class OccasionsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/occasions`;

  list() {
    return this.http.get<Occasion[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<Occasion>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateOccasionRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



