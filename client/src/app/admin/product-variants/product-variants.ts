import { HttpErrorResponse } from '@angular/common/http';
import { CurrencyPipe } from '@angular/common';
import { Component, DestroyRef, computed, inject, linkedSignal, signal, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, map, merge, tap } from 'rxjs';
import { CatalogPagination, paginateCatalog } from '../catalog-pagination/catalog-pagination';
import { ProductVariantsService, type Lookup, type ProductVariant, type ProductVariantRequest, type SizeOptionLookup, type VariantProductLookup } from './product-variants.service';

const MAX_SKU_LENGTH = 100;
const columns = [
  { key: 'productName', label: 'Product' },
  { key: 'sku', label: 'SKU' },
  { key: 'colorName', label: 'Color' },
  { key: 'sizeOptionName', label: 'Size' },
  { key: 'stockQuantity', label: 'Quantity' },
  { key: 'price', label: 'Price' },
  { key: 'isActive', label: 'Status' },
] as const;
type VariantSort = typeof columns[number]['key'];
interface VariantFilters {
  search: string;
  color: string | null;
  size: string | null;
  status: 'all' | 'active' | 'inactive';
  sortBy: VariantSort;
  descending: boolean;
  pageSize: number;
}
const textOrder = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function filterNames(names: string[], selected: string | null): string[] {
  const choices = new Set(names.filter(Boolean));
  if (selected) choices.add(selected);
  return [...choices].sort(textOrder.compare);
}

@Component({
  selector: 'app-product-variants',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, CurrencyPipe, CatalogPagination],
  templateUrl: './product-variants.html',
  styleUrls: ['./product-variants.css', '../products/products-list.css'],
})
export class ProductVariants implements OnInit {
  private readonly service = inject(ProductVariantsService);
  private readonly destroyRef = inject(DestroyRef);
  readonly variants = signal<ProductVariant[]>([]);
  readonly products = signal<VariantProductLookup[]>([]);
  readonly colors = signal<Lookup[]>([]);
  readonly sizeOptions = signal<SizeOptionLookup[]>([]);
  readonly variantToDelete = signal<ProductVariant | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<ProductVariant | null>(null);
  readonly selectedExistingVariant = signal<ProductVariant | null>(null);
  readonly editingNewSku = signal(false);
  readonly formOpen = signal(false);

  readonly columns = columns;
  readonly pageSizes = [10, 25, 50];
  readonly statusOptions = [
    { value: 'all', label: 'All statuses' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' },
  ] as const;
  readonly filters = signal<VariantFilters>({
    search: '', color: null, size: null, status: 'all', sortBy: 'productName', descending: false, pageSize: 10,
  });
  readonly requestedPage = linkedSignal({ source: this.filters, computation: () => 1 });
  readonly filterColors = computed(() => filterNames(this.variants().map(variant => variant.colorName), this.filters().color));
  readonly filterSizes = computed(() => filterNames(this.variants().map(variant => variant.sizeOptionName), this.filters().size));
  readonly matchingVariants = computed(() => {
    const { search, color, size, status, sortBy, descending } = this.filters();
    const term = search.trim().toLowerCase();
    const styleCodes = new Map(this.products().map(product => [product.id, product.styleCode]));
    const matches = this.variants().filter(variant =>
      (color === null || variant.colorName === color)
      && (size === null || variant.sizeOptionName === size)
      && (status === 'all' || variant.isActive === (status === 'active'))
      && (!term || [variant.productName, styleCodes.get(variant.productId), variant.sku, variant.colorName, variant.sizeOptionName]
        .some(value => value?.toLowerCase().includes(term))),
    );

    return matches.sort((a, b) => {
      const left = a[sortBy];
      const right = b[sortBy];
      const order = typeof left === 'number' && typeof right === 'number'
        ? left - right
        : sortBy === 'isActive'
          ? Number(b.isActive) - Number(a.isActive)
          : textOrder.compare(String(left), String(right));
      return order * (descending ? -1 : 1) || textOrder.compare(a.sku, b.sku) || a.id - b.id;
    });
  });
  readonly page = computed(() => paginateCatalog(this.matchingVariants(), this.requestedPage(), this.filters().pageSize));

  updateFilters(changes: Partial<VariantFilters>): void {
    this.filters.update(filters => ({ ...filters, ...changes }));
  }

  sortVariants(sortBy: VariantSort): void {
    this.updateFilters({ sortBy, descending: this.filters().sortBy === sortBy && !this.filters().descending });
  }

  readonly form = new FormGroup({
    productId: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }),
    colorId: new FormControl<number | null>(null),
    sizeOptionId: new FormControl<number | null>(null),
    sku: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(MAX_SKU_LENGTH)] }),
    price: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    stockQuantity: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    const { productId, colorId, sizeOptionId } = this.form.controls;
    const productChanges = productId.valueChanges.pipe(tap(() => {
      const selectedSize = sizeOptionId.value;
      if (selectedSize !== null && !this.isSizeAvailable(selectedSize)) {
        sizeOptionId.setValue(null, { emitEvent: false });
      }
    }));
    merge(productChanges, colorId.valueChanges, sizeOptionId.valueChanges)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.prefillNewVariant());
    this.load();
  }

  availableSizes(): SizeOptionLookup[] {
    const product = this.products().find(item => item.id === this.form.controls.productId.value);
    const groupId = product?.sizeGroupId;
    return groupId == null ? [] : this.sizeOptions().filter(size => size.sizeGroupId === groupId);
  }

  savedUnavailableSize(): ProductVariant | null {
    const variant = this.editing();
    const { productId, sizeOptionId } = this.form.getRawValue();
    return variant && sizeOptionId !== null && variant.productId === productId
      && variant.sizeOptionId === sizeOptionId && !this.isSizeAvailable(sizeOptionId) ? variant : null;
  }

  private isSizeAvailable(sizeOptionId: number): boolean {
    return this.availableSizes().some(size => size.id === sizeOptionId);
  }

  load(): void {
    this.loading.set(true);
    this.loadError.set('');
    forkJoin({ variants: this.service.list(), lookups: this.service.lookups() })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: result => {
          this.variants.set(result.variants);
          this.products.set(result.lookups.products);
          this.colors.set(result.lookups.colors);
          this.sizeOptions.set(result.lookups.sizeOptions);
        },
        error: () => this.loadError.set('Could not load product variants or lookups.'),
      });
  }

  openForm(variant: ProductVariant | null = null): void {
    this.actionError.set('');
    this.editing.set(variant);
    this.selectedExistingVariant.set(null);
    this.editingNewSku.set(false);
    this.form.reset(variant ? {
      productId: variant.productId, colorId: variant.colorId, sizeOptionId: variant.sizeOptionId,
      sku: variant.sku, price: variant.price, stockQuantity: variant.stockQuantity, isActive: variant.isActive,
    } : {
      productId: 0, colorId: null, sizeOptionId: null, sku: '', price: 0, stockQuantity: 0, isActive: true,
    }, { emitEvent: false });
    this.formOpen.set(true);
  }

  closeForm(): void { this.formOpen.set(false); this.actionError.set(''); }

  private prefillNewVariant(): void {
    this.actionError.set('');
    if (!this.formOpen() || this.editing()) return;

    this.editingNewSku.set(false);
    const { productId, colorId, sizeOptionId } = this.form.getRawValue();
    const product = this.products().find(item => item.id === productId);
    const variantsForColor = this.variants().filter(variant =>
      variant.productId === productId && variant.colorId === colorId,
    );
    const existing = variantsForColor.find(variant => variant.sizeOptionId === sizeOptionId);
    const latest = variantsForColor.reduce<ProductVariant | undefined>(
      (newest, variant) => !newest || variant.id > newest.id ? variant : newest,
      undefined,
    );
    const source = existing ?? latest;

    this.selectedExistingVariant.set(existing ?? null);
    this.form.patchValue({
      stockQuantity: source?.stockQuantity ?? 0,
      price: source?.price ?? 0,
      sku: existing?.sku ?? (product ? this.generateSku(product, colorId, sizeOptionId) : ''),
    });
  }

  private generateSku(product: VariantProductLookup, colorId: number | null, sizeOptionId: number | null): string {
    const color = this.colors().find(item => item.id === colorId);
    const size = this.sizeOptions().find(item => item.id === sizeOptionId);
    const styleCode = this.skuPart(product.styleCode) || `PRODUCT-${product.id}`;
    // Cap each option so a long label leaves room for the style code and a collision suffix.
    const optionSuffix = [
      colorId === null ? '' : this.skuPart(color?.name) || `COLOR-${colorId}`,
      sizeOptionId === null ? '' : this.skuPart(size?.name) || `SIZE-${sizeOptionId}`,
    ].filter(Boolean).map(part => `-${part.slice(0, 32).replace(/-+$/, '')}`).join('');
    const makeSku = (suffix = '') => {
      const styleLength = MAX_SKU_LENGTH - optionSuffix.length - suffix.length;
      return `${styleCode.slice(0, styleLength).replace(/-+$/, '')}${optionSuffix}${suffix}`;
    };
    const used = new Set(this.variants().map(variant => variant.sku.trim().toUpperCase()));
    let candidate = makeSku();

    for (let index = 2; used.has(candidate); index++) {
      candidate = makeSku(`-${index}`);
    }
    return candidate;
  }

  private skuPart(value: string | null | undefined): string {
    return (value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase()
      .replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  isSizeTaken(sizeOptionId: number | null): boolean {
    const productId = this.form.controls.productId.value;
    const colorId = this.form.controls.colorId.value;
    const editingId = this.editing()?.id;

    if (!productId) {
      return false;
    }

    return this.variants().some(variant =>
      variant.id !== editingId &&
      variant.productId === productId &&
      variant.colorId === colorId &&
      variant.sizeOptionId === sizeOptionId,
    );
  }

  saveVariant(): void {
    if (this.saving()) return;
    const value = this.form.getRawValue();
    const sku = value.sku.trim();
    if (this.form.invalid || !sku) {
      this.actionError.set('Complete the required Product, SKU, Price, and Quantity fields.');
      return;
    }

    if (value.sizeOptionId !== null && !this.isSizeAvailable(value.sizeOptionId) && !this.savedUnavailableSize()) {
      this.actionError.set('Choose an active size from this product’s size group.');
      return;
    }

    if (this.isSizeTaken(value.sizeOptionId)) {
      this.actionError.set('A variant already exists for this product, color, and size.');
      return;
    }

    const request: ProductVariantRequest = {
      productId: value.productId,
      colorId: value.colorId,
      sizeOptionId: value.sizeOptionId,
      sku,
      price: value.price,
      stockQuantity: value.stockQuantity,
      isActive: value.isActive,
    };
    this.saving.set(true);
    const variant = this.editing();
    const operation = variant ? this.service.update(variant.id, request) : this.service.create(request).pipe(map(() => undefined));
    operation.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.closeForm(); this.load(); },
      error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not save the product variant.'),
    });
  }

  deleteVariant(variant: ProductVariant): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.service.delete(variant.id).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => this.load(),
      error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not delete the product variant.'),
    });
  }
}
