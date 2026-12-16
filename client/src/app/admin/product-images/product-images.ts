import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, linkedSignal, signal, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin, type Subscription } from 'rxjs';
import { CatalogPagination, paginateCatalog } from '../catalog-pagination/catalog-pagination';
import { ProductsService, type Product, type ProductListNavigationState } from '../products/products.service';
import { PRODUCT_IMAGE_TYPES, type ProductImage, type ProductImageColor, type ProductImageType } from './product-images.models';
import { ProductImagesService } from './product-images.service';
import { ProductImageUpload } from './product-image-upload/product-image-upload';
import { ProductImageActions } from './product-image-actions/product-image-actions';

@Component({
  selector: 'app-product-images',
  standalone: true,
  imports: [FormsModule, RouterLink, ProductImageUpload, ProductImageActions, CatalogPagination],
  templateUrl: './product-images.html',
  styleUrls: ['./product-images.css', './product-images-browse.css'],
})
export class ProductImages implements OnInit {
  private readonly productsService = inject(ProductsService);
  private readonly imagesService = inject(ProductImagesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private initialProductId = Number(this.route.snapshot.queryParamMap.get('productId')) || null;
  private galleryRequest?: Subscription;

  readonly listNavigationState: ProductListNavigationState = {
    productListQuery: (inject(Location).getState() as ProductListNavigationState | null)?.productListQuery,
  };

  readonly products = signal<Product[]>([]);
  readonly selectedProductId = signal<number | null>(null);
  readonly images = signal<ProductImage[]>([]);
  readonly colors = signal<ProductImageColor[]>([]);
  readonly productSearch = signal('');
  readonly photoSearch = signal('');
  readonly colorFilter = signal('all');
  readonly typeFilter = signal<ProductImageType | null>(null);
  readonly statusFilter = signal<'all' | 'active' | 'inactive' | 'cover'>('all');
  readonly photoSort = signal<'gallery' | 'newest' | 'oldest' | 'type' | 'color'>('gallery');
  readonly photoPageSize = signal(8);
  readonly photoPageSizes = [4, 8, 12, 24];
  readonly imageTypes = PRODUCT_IMAGE_TYPES;
  readonly requestedPhotoPage = linkedSignal({
    source: () => [this.selectedProductId(), this.photoSearch(), this.colorFilter(), this.typeFilter(),
      this.statusFilter(), this.photoSort(), this.photoPageSize()],
    computation: () => 1,
  });
  readonly productsLoading = signal(true);
  readonly uploadOpen = signal(false);
  readonly uploadBusy = signal(false);
  readonly actionBusy = signal(false);
  readonly actionNotice = signal('');
  readonly imageLimit = signal<number | null>(null);
  readonly draftImageLimit = signal<number | null>(null);
  readonly limitOptions = Array.from({ length: 24 }, (_, index) => index + 1);
  readonly limitSaving = signal(false);
  readonly limitError = signal('');
  readonly limitNotice = signal('');
  readonly remainingSlots = computed(() => Math.max(0, (this.imageLimit() ?? 0) - this.images().length));
  readonly canUpload = computed(() => this.selectedProductId() !== null && !this.galleryLoading()
    && !this.galleryError() && !this.uploadOpen() && !this.uploadBusy() && !this.limitSaving() && !this.actionBusy()
    && this.remainingSlots() > 0);
  readonly canSaveLimit = computed(() => {
    const limit = this.draftImageLimit();
    return this.selectedProductId() !== null && this.imageLimit() !== null && !this.galleryLoading()
      && !this.uploadOpen() && !this.uploadBusy() && !this.limitSaving() && !this.actionBusy() && !this.galleryError()
      && limit !== null && Number.isInteger(limit) && limit >= 1 && limit <= 24
      && limit >= this.images().length && limit !== this.imageLimit();
  });
  readonly preferredUploadColorId = computed(() => {
    const filter = this.colorFilter();
    if (filter === 'shared') return null;
    if (filter === 'all') return this.colors().length === 1 ? this.colors()[0].id : null;
    return Number(filter);
  });
  readonly galleryLoading = signal(false);
  readonly productsError = signal('');
  readonly galleryError = signal('');
  readonly failedImageIds = signal<ReadonlySet<number>>(new Set());

  readonly selectedProduct = computed(() =>
    this.products().find(product => product.id === this.selectedProductId()) ?? null,
  );
  readonly productChoices = computed(() => {
    const term = this.productSearch().trim().toLowerCase();
    return this.products().filter(product => product.id === this.selectedProductId()
      || product.name.toLowerCase().includes(term) || product.styleCode?.toLowerCase().includes(term));
  });
  readonly browsingLocked = computed(() => this.uploadOpen() || this.limitSaving() || this.actionBusy());
  readonly activeCount = computed(() => this.images().filter(image => image.isActive).length);
  readonly visibleImages = computed(() => {
    const color = this.colorFilter();
    const type = this.typeFilter();
    const status = this.statusFilter();
    const term = this.photoSearch().trim().toLowerCase();
    const matches = this.images().filter(image =>
      (color === 'all' || image.colorId === null || image.colorId === Number(color))
      && (type === null || image.imageType === type)
      && (status === 'all' || (status === 'cover' ? image.isPrimary : image.isActive === (status === 'active')))
      && (!term || [image.altText, this.imageTypeLabel(image), image.colorName ?? 'Shared']
        .some(text => text.toLowerCase().includes(term))),
    );
    switch (this.photoSort()) {
      case 'newest': return matches.sort((a, b) => Date.parse(b.createdAtUtc) - Date.parse(a.createdAtUtc) || b.id - a.id);
      case 'oldest': return matches.sort((a, b) => Date.parse(a.createdAtUtc) - Date.parse(b.createdAtUtc) || a.id - b.id);
      case 'type': return matches.sort((a, b) => this.imageTypeLabel(a).localeCompare(this.imageTypeLabel(b)));
      case 'color': return matches.sort((a, b) => (a.colorName ?? 'Shared').localeCompare(b.colorName ?? 'Shared'));
      default: return matches;
    }
  });
  readonly photoPage = computed(() => paginateCatalog(this.visibleImages(), this.requestedPhotoPage(), this.photoPageSize()));

  resetPhotoFilters(): void {
    this.photoSearch.set('');
    this.colorFilter.set('all');
    this.typeFilter.set(null);
    this.statusFilter.set('all');
  }

  ngOnInit(): void {
    this.loadProducts();
  }

  loadProducts(): void {
    this.productsLoading.set(true);
    this.productsError.set('');
    this.productsService.list()
      .pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.productsLoading.set(false)))
      .subscribe({
        next: products => {
          this.products.set(products);
          const candidate = this.selectedProductId() ?? this.initialProductId;
          this.initialProductId = null;
          this.selectProduct(products.some(product => product.id === candidate) ? candidate : null);
        },
        error: (error: HttpErrorResponse) => {
          this.products.set([]);
          this.selectProduct(null);
          this.productsError.set(this.errorMessage(error, 'Could not load products.'));
        },
      });
  }

  selectProduct(productId: number | null): void {
    if (this.uploadOpen() || this.uploadBusy() || this.limitSaving() || this.actionBusy()) return;
    this.actionNotice.set('');
    this.limitNotice.set('');
    this.limitError.set('');
    // Cancel the previous request when selection changes, so late responses cannot replace the new gallery.
    this.galleryRequest?.unsubscribe();
    this.selectedProductId.set(productId);
    this.resetPhotoFilters();
    this.loadGallery();
  }

  loadGallery(): void {
    if (this.actionBusy()) return;
    this.galleryRequest?.unsubscribe();
    this.images.set([]);
    this.colors.set([]);
    this.imageLimit.set(null);
    this.draftImageLimit.set(null);
    this.failedImageIds.set(new Set());
    this.galleryError.set('');
    const productId = this.selectedProductId();
    if (productId === null) {
      this.galleryLoading.set(false);
      return;
    }

    this.galleryLoading.set(true);
    this.galleryRequest = forkJoin({
      images: this.imagesService.list(productId),
      colors: this.imagesService.colors(productId),
      limit: this.imagesService.getLimit(productId),
    }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.galleryLoading.set(false)))
      .subscribe({
        next: ({ images, colors, limit }) => {
          this.imageLimit.set(limit.imageLimit);
          this.draftImageLimit.set(limit.imageLimit);
          this.images.set([...images].sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id));
          this.colors.set(colors);
          const filter = this.colorFilter();
          if (filter !== 'all' && filter !== 'shared' && !colors.some(color => color.id === Number(filter))) {
            this.colorFilter.set('all');
          }
        },
        error: (error: HttpErrorResponse) => {
          this.galleryError.set(this.errorMessage(error, 'Could not load the product image gallery.'));
        },
      });
  }

  onImageChanged(message: string): void {
    this.actionNotice.set(message);
    this.loadGallery();
  }

  openUpload(): void {
    if (this.canUpload()) this.uploadOpen.set(true);
  }

  saveLimit(): void {
    if (!this.canSaveLimit()) return;
    const productId = this.selectedProductId();
    const limit = this.draftImageLimit();
    if (productId === null || limit === null) return;
    this.limitSaving.set(true);
    this.limitError.set('');
    this.limitNotice.set('');
    this.imagesService.updateLimit(productId, limit).pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.limitSaving.set(false)),
    ).subscribe({
      next: () => {
        this.imageLimit.set(limit);
        this.limitNotice.set(`Maximum changed to ${limit} photos.`);
      },
      error: (error: HttpErrorResponse) => this.limitError.set(this.errorMessage(error, 'Could not update the image limit.')),
    });
  }

  imageTypeLabel(image: ProductImage): string {
    return PRODUCT_IMAGE_TYPES.find(type => type.value === image.imageType)?.label ?? 'Other';
  }

  imageAlt(image: ProductImage): string {
    return image.altText.trim() || `${this.selectedProduct()?.name ?? 'Product'} — ${this.imageTypeLabel(image)}`;
  }

  imageFailed(id: number): void {
    this.failedImageIds.update(ids => new Set([...ids, id]));
  }

  private errorMessage(error: HttpErrorResponse, fallback: string): string {
    if (error.status === 401) return 'Your session has expired. Sign in again.';
    if (error.status === 403) return 'You do not have permission to view this information.';
    return typeof error.error?.message === 'string' ? error.error.message : fallback;
  }
}
