import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface ClosureType {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateClosureTypeRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class ClosureTypesService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/closure-types`;

  list() {
    return this.http.get<ClosureType[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<ClosureType>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateClosureTypeRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



