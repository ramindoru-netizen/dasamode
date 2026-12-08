import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { ProductTypesService, type ProductType } from './product-types.service';

@Component({ selector: 'app-product-types', standalone: true, imports: [ReactiveFormsModule, RouterLink], templateUrl: './product-types.html', styleUrl: './product-types.css' })
export class ProductTypes implements OnInit {
  private readonly service = inject(ProductTypesService);
  readonly productTypes = signal<ProductType[]>([]); readonly productTypeToDelete = signal<ProductType | null>(null); readonly loading = signal(true); readonly loadError = signal(''); readonly actionError = signal(''); readonly saving = signal(false); readonly editing = signal<ProductType | null>(null); readonly formOpen = signal(false);
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }), sortOrder: new FormControl(0, { nonNullable: true }), isActive: new FormControl(true, { nonNullable: true }) });
  ngOnInit(): void { this.loadProductTypes(); }
  loadProductTypes(): void { this.loading.set(true); this.loadError.set(''); this.service.list().pipe(finalize(() => this.loading.set(false))).subscribe({ next: items => this.productTypes.set(items), error: () => this.loadError.set('Could not load product types.') }); }
  openForm(item: ProductType | null = null): void { this.actionError.set(''); this.editing.set(item); this.form.reset({ name: item?.name ?? '', sortOrder: item?.sortOrder ?? 0, isActive: item?.isActive ?? true }); this.formOpen.set(true); }
  closeForm(): void { this.formOpen.set(false); this.actionError.set(''); }
  saveProductType(): void { if (this.saving()) return; const value = this.form.getRawValue(); const name = value.name.trim(); if (this.form.invalid || !name) { this.actionError.set('Enter a product type name of 1 to 100 characters.'); return; } this.saving.set(true); const item = this.editing(); const operation = item ? this.service.update(item.id, { ...value, name }) : this.service.create({ ...value, name }).pipe(map(() => undefined)); operation.pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => { this.closeForm(); this.loadProductTypes(); }, error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not save the product type.') }); }
  deleteProductType(item: ProductType): void { if (this.saving()) return; this.saving.set(true); this.service.delete(item.id).pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => this.loadProductTypes(), error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not delete the product type.') }); }
}
