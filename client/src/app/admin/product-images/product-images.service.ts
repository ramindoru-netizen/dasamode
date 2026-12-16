import { HttpClient, HttpHeaders, type HttpEvent } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { type Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  type ProductImage,
  type ProductImageColor,
  type ProductImageLimit,
  type ReorderProductImagesRequest,
  type UpdateProductImageRequest,
  type UploadProductImagesRequest,
} from './product-images.models';

@Injectable({ providedIn: 'root' })
export class ProductImagesService {
  private readonly http = inject(HttpClient);
  private readonly writeHeaders = new HttpHeaders({ 'X-DasaMode-Request': '1' });

  private url(productId: number): string {
    return `${environment.apiBaseUrl}/admin/products/${productId}/images`;
  }

  list(productId: number): Observable<ProductImage[]> {
    return this.http.get<ProductImage[]>(this.url(productId));
  }

  colors(productId: number): Observable<ProductImageColor[]> {
    return this.http.get<ProductImageColor[]>(`${this.url(productId)}/colors`);
  }

  getLimit(productId: number): Observable<ProductImageLimit> {
    return this.http.get<ProductImageLimit>(`${this.url(productId)}/limit`);
  }

  updateLimit(productId: number, imageLimit: number): Observable<void> {
    return this.http.put<void>(`${this.url(productId)}/limit`, { imageLimit }, {
      headers: this.writeHeaders,
    });
  }

  upload(productId: number, request: UploadProductImagesRequest): Observable<HttpEvent<ProductImage[]>> {
    const formData = new FormData();

    for (const file of request.files) {
      formData.append('Files', file, file.name);
    }

    if (request.colorId !== null) {
      formData.append('ColorId', String(request.colorId));
    }

    formData.append('AltText', request.altText.trim());
    formData.append('ImageType', String(request.imageType));

    // Let the browser set multipart/form-data and its boundary.
    return this.http.post<ProductImage[]>(this.url(productId), formData, {
      headers: this.writeHeaders,
      observe: 'events',
      reportUploadProgress: true,
    });
  }

  update(productId: number, imageId: number, request: UpdateProductImageRequest): Observable<void> {
    return this.http.put<void>(`${this.url(productId)}/${imageId}`, request, {
      headers: this.writeHeaders,
    });
  }

  reorder(productId: number, imageIds: number[]): Observable<void> {
    // imageIds must contain the entire gallery, including inactive and filtered images.
    const request: ReorderProductImagesRequest = { imageIds };
    return this.http.put<void>(`${this.url(productId)}/reorder`, request, {
      headers: this.writeHeaders,
    });
  }

  setPrimary(productId: number, imageId: number): Observable<void> {
    return this.http.put<void>(`${this.url(productId)}/${imageId}/primary`, null, {
      headers: this.writeHeaders,
    });
  }

  delete(productId: number, imageId: number): Observable<void> {
    return this.http.delete<void>(`${this.url(productId)}/${imageId}`, {
      headers: this.writeHeaders,
    });
  }
}
