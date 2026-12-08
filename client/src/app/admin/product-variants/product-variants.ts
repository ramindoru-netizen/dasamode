import { HttpErrorResponse } from '@angular/common/http';
import { CurrencyPipe } from '@angular/common';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, map } from 'rxjs';
import { ProductVariantsService, type Lookup, type ProductVariant, type ProductVariantRequest, type SizeOptionLookup } from './product-variants.service';

@Component({
  selector: 'app-product-variants',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, CurrencyPipe],
  templateUrl: './product-variants.html',
  styleUrl: './product-variants.css',
})
export class ProductVariants implements OnInit {
  private readonly service = inject(ProductVariantsService);
  readonly variants = signal<ProductVariant[]>([]);
  readonly products = signal<Lookup[]>([]);
  readonly colors = signal<Lookup[]>([]);
  readonly sizeOptions = signal<SizeOptionLookup[]>([]);
  readonly variantToDelete = signal<ProductVariant | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<ProductVariant | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    productId: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }),
    colorId: new FormControl<number | null>(null),
    sizeOptionId: new FormControl<number | null>(null),
    sku: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }),
    price: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    stockQuantity: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(0)] }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void { this.load(); }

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
    this.form.reset(variant ? {
      productId: variant.productId, colorId: variant.colorId, sizeOptionId: variant.sizeOptionId,
      sku: variant.sku, price: variant.price, stockQuantity: variant.stockQuantity, isActive: variant.isActive,
    } : {
      productId: 0, colorId: null, sizeOptionId: null, sku: '', price: 0, stockQuantity: 0, isActive: true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void { this.formOpen.set(false); this.actionError.set(''); }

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
    if (this.form.invalid) {
      this.actionError.set('Complete the required Product, SKU, Price, and Quantity fields.');
      return;
    }

    const value = this.form.getRawValue();
    if (this.isSizeTaken(value.sizeOptionId)) {
      this.actionError.set('This Product already has the selected Color and Size. Choose another Size.');
      return;
    }

    const request: ProductVariantRequest = {
      productId: value.productId,
      colorId: value.colorId,
      sizeOptionId: value.sizeOptionId,
      sku: value.sku.trim(),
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
