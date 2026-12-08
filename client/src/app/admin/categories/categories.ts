import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { CategoriesService, type Category } from './categories.service';

@Component({ selector: 'app-categories', standalone: true, imports: [ReactiveFormsModule, RouterLink], templateUrl: './categories.html', styleUrl: './categories.css' })
export class Categories implements OnInit {
  private readonly service = inject(CategoriesService);
  readonly categories = signal<Category[]>([]); readonly categoryToDelete = signal<Category | null>(null); readonly loading = signal(true); readonly loadError = signal(''); readonly actionError = signal(''); readonly saving = signal(false); readonly editing = signal<Category | null>(null); readonly formOpen = signal(false);
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }), slug: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }), parentCategoryId: new FormControl<number | null>(null), sortOrder: new FormControl(0, { nonNullable: true }), isActive: new FormControl(true, { nonNullable: true }) });
  ngOnInit(): void { this.loadCategories(); }
  loadCategories(): void { this.loading.set(true); this.loadError.set(''); this.service.list().pipe(finalize(() => this.loading.set(false))).subscribe({ next: items => this.categories.set(items), error: () => this.loadError.set('Could not load categories.') }); }
  openForm(item: Category | null = null): void { this.actionError.set(''); this.editing.set(item); this.form.reset({ name: item?.name ?? '', slug: item?.slug ?? '', parentCategoryId: item?.parentCategoryId ?? null, sortOrder: item?.sortOrder ?? 0, isActive: item?.isActive ?? true }); this.formOpen.set(true); }
  closeForm(): void { this.formOpen.set(false); this.actionError.set(''); }
  saveCategory(): void { if (this.saving()) return; const value = this.form.getRawValue(); const request = { ...value, name: value.name.trim(), slug: value.slug.trim().toLowerCase() }; if (this.form.invalid || !request.name || !request.slug) { this.actionError.set('Enter a category name and slug of 1 to 100 characters.'); return; } this.saving.set(true); const item = this.editing(); const operation = item ? this.service.update(item.id, request) : this.service.create(request).pipe(map(() => undefined)); operation.pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => { this.closeForm(); this.loadCategories(); }, error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not save the category.') }); }
  deleteCategory(item: Category): void { if (this.saving()) return; this.saving.set(true); this.service.delete(item.id).pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => this.loadCategories(), error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not delete the category.') }); }
}
