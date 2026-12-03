import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Pattern {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdatePatternRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class PatternsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/patterns`;

  list() {
    return this.http.get<Pattern[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<Pattern>(this.apiUrl, { name });
  }

  update(id: number, request: UpdatePatternRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



