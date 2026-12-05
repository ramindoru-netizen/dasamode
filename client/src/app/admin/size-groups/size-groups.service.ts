import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { environment } from '../../environments/environment';

export interface SizeGroup { id: number; name: string; isActive: boolean; }
export interface UpdateSizeGroupRequest { name: string; isActive: boolean; }

@Injectable({ providedIn: 'root' })
export class SizeGroupsService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = `${environment.apiBaseUrl}/admin/size-groups`;
  list() { return this.http.get<SizeGroup[]>(this.apiUrl); }
  create(name: string) { return this.http.post<SizeGroup>(this.apiUrl, { name }); }
  update(id: number, request: UpdateSizeGroupRequest) { return this.http.put<void>(`${this.apiUrl}/${id}`, request); }
  delete(id: number) { return this.http.delete<void>(`${this.apiUrl}/${id}`); }
}
