import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface SizeOption { id: number; sizeGroupId: number; sizeGroupName: string; label: string; sortOrder: number; isActive: boolean; }
export interface SizeOptionRequest { sizeGroupId: number; label: string; sortOrder: number; isActive: boolean; }

@Injectable({ providedIn: 'root' })
export class SizeOptionsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/size-options`;
  list() { return this.http.get<SizeOption[]>(this.apiUrl); }
  create(request: Omit<SizeOptionRequest, 'isActive'>) { return this.http.post<SizeOption>(this.apiUrl, request); }
  update(id: number, request: SizeOptionRequest) { return this.http.put<void>(`${this.apiUrl}/${id}`, request); }
  delete(id: number) { return this.http.delete<void>(`${this.apiUrl}/${id}`); }
}
