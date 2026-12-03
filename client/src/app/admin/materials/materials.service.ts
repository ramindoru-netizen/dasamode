import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface Material {
  id: number;
  name: string;
  isActive: boolean;
}

export interface UpdateMaterialRequest {
  name: string;
  isActive: boolean;
}

@Injectable({ providedIn: 'root' })
export class MaterialsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/materials`;

  list() {
    return this.http.get<Material[]>(this.apiUrl);
  }

  create(name: string) {
    return this.http.post<Material>(this.apiUrl, { name });
  }

  update(id: number, request: UpdateMaterialRequest) {
    return this.http.put<void>(`${this.apiUrl}/${id}`, request);
  }

  delete(id: number) {
    return this.http.delete<void>(`${this.apiUrl}/${id}`);
  }
}



