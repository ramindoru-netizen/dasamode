export enum ProductImageType {
  Front = 1,
  Back = 2,
  Model = 3,
  Detail = 4,
  Side = 5,
  Other = 6,
}

export const PRODUCT_IMAGE_TYPES = [
  { value: ProductImageType.Front, label: 'Front' },
  { value: ProductImageType.Back, label: 'Back' },
  { value: ProductImageType.Model, label: 'Model' },
  { value: ProductImageType.Detail, label: 'Detail' },
  { value: ProductImageType.Side, label: 'Side' },
  { value: ProductImageType.Other, label: 'Other' },
] as const;

export interface ProductImage {
  id: number;
  productId: number;
  colorId: number | null;
  colorName: string | null;
  colorHexCode: string | null;
  altText: string;
  imageType: ProductImageType;
  isPrimary: boolean;
  sortOrder: number;
  isActive: boolean;
  width: number;
  height: number;
  fileSizeBytes: number;
  contentType: string;
  createdAtUtc: string;
  imageUrl: string;
  thumbnailUrl: string;
}

export interface ProductImageColor {
  id: number;
  name: string;
  hexCode: string | null;
}

export interface UploadProductImagesRequest {
  files: readonly File[];
  colorId: number | null;
  altText: string;
  imageType: ProductImageType;
}

export interface UpdateProductImageRequest {
  colorId: number | null;
  altText: string;
  imageType: ProductImageType;
  isActive: boolean;
}

export interface ReorderProductImagesRequest {
  imageIds: number[];
}

export interface ProductImageLimit {
  imageLimit: number;
}
