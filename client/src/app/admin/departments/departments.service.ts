import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Department {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateDepartmentRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class DepartmentsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/departments`;

  list() {
    return this.http.get<Department[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<Department>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateDepartmentRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}
