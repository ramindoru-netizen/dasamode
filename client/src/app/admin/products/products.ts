import { Location } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, inject, signal, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, finalize, map, merge, of, switchMap } from 'rxjs';
import { ProductsService, type Lookup, type Product, type ProductCompletion, type ProductListItem, type ProductListNavigationState, type ProductListQuery, type ProductPage, type ProductRequest, type ProductSort } from './products.service';

@Component({ selector: 'app-products', standalone: true, imports: [ReactiveFormsModule, RouterLink], templateUrl: './products.html', styleUrls: ['./products.css', './products-list.css'] })
export class Products implements OnInit {
  private readonly service = inject(ProductsService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly pageRequests = new Subject<ProductListQuery>();
  private readonly listQuery = signal<ProductListQuery | undefined>(undefined);

  readonly listNavigationState = computed<ProductListNavigationState>(() => ({ productListQuery: this.listQuery() }));
  readonly result = signal<ProductPage>({ items: [], page: 1, pageSize: 10, totalCount: 0 });
  readonly pageCount = computed(() => Math.max(1, Math.ceil(this.result().totalCount / this.result().pageSize)));
  readonly sortBy = signal<ProductSort>('name');
  readonly descending = signal(false);
  readonly search = new FormControl('', { nonNullable: true });
  readonly completion = new FormControl<ProductCompletion>('all', { nonNullable: true });
  readonly pageSize = new FormControl(10, { nonNullable: true });
  readonly columns: readonly { key: ProductSort; label: string }[] = [
    { key: 'name', label: 'Name' },
    { key: 'styleCode', label: 'Style Code' },
    { key: 'category', label: 'Category' },
    { key: 'productType', label: 'Product Type' },
    { key: 'department', label: 'Department' },
    { key: 'status', label: 'Status' },
    { key: 'variants', label: 'Variants' },
    { key: 'images', label: 'Images' },
  ];

  readonly categories = signal<Lookup[]>([]); readonly productTypes = signal<Lookup[]>([]); readonly departments = signal<Lookup[]>([]); readonly sizeGroups = signal<Lookup[]>([]); readonly garmentStyles = signal<Lookup[]>([]); readonly patterns = signal<Lookup[]>([]); readonly materials = signal<Lookup[]>([]); readonly closureTypes = signal<Lookup[]>([]); readonly necklinesCollars = signal<Lookup[]>([]); readonly sleeveStyles = signal<Lookup[]>([]); readonly seasons = signal<Lookup[]>([]); readonly occasions = signal<Lookup[]>([]); readonly productToDelete = signal<Product | null>(null);
  readonly loading = signal(true); readonly loadError = signal(''); readonly actionError = signal(''); readonly saving = signal(false); readonly editing = signal<ProductListItem | null>(null); readonly formOpen = signal(false);
  readonly sizedVariantCount = computed(() => this.editing()?.sizedVariantCount ?? 0);
  readonly unavailableSizeGroup = computed(() => {
    const row = this.editing();
    const id = row?.product.sizeGroupId;
    if (id == null || this.sizeGroups().some(group => group.id === id)) return null;
    return { id, name: row?.sizeGroupName ?? `Size group ${id}` };
  });
  readonly loadingLookups = signal(true);
  readonly lookupError = signal('');
  readonly statuses = [{ value: 0, label: 'Draft' }, { value: 1, label: 'Published' }, { value: 2, label: 'Archived' }];
  readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)] }), styleCode: new FormControl<string | null>(null, Validators.maxLength(100)), slug: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/\S/), Validators.maxLength(200)] }),
    categoryId: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }), productTypeId: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }), departmentId: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }), sizeGroupId: new FormControl<number | null>(null), garmentStyleId: new FormControl<number | null>(null), patternId: new FormControl<number | null>(null), materialId: new FormControl<number | null>(null), closureTypeId: new FormControl<number | null>(null), necklineCollarId: new FormControl<number | null>(null), sleeveStyleId: new FormControl<number | null>(null), seasonId: new FormControl<number | null>(null), occasionId: new FormControl<number | null>(null),
    explain1: new FormControl<string | null>(null, Validators.maxLength(500)), explain2: new FormControl<string | null>(null, Validators.maxLength(500)), description1: new FormControl<string | null>(null, Validators.maxLength(2000)), description2: new FormControl<string | null>(null, Validators.maxLength(2000)), status: new FormControl(0, { nonNullable: true }),
  });
  ngOnInit(): void {
    const savedQuery = (this.location.getState() as ProductListNavigationState | null)?.productListQuery;
    if (savedQuery) {
      this.search.setValue(savedQuery.search, { emitEvent: false });
      this.completion.setValue(savedQuery.completion, { emitEvent: false });
      this.sortBy.set(savedQuery.sortBy);
      this.descending.set(savedQuery.descending);
      this.pageSize.setValue(savedQuery.pageSize, { emitEvent: false });
    }

    this.pageRequests.pipe(
      switchMap(query => this.service.listPage(query).pipe(catchError(() => of(null)))),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe(page => {
      if (page) {
        this.result.set(page);
        const query = this.listQuery();
        if (query && query.page !== page.page) {
          this.rememberListQuery({ ...query, page: page.page });
        }
      } else {
        this.loadError.set('Could not load products.');
      }
      this.loading.set(false);
    });

    merge(
      this.search.valueChanges.pipe(map(value => value.trim()), debounceTime(250), distinctUntilChanged()),
      this.completion.valueChanges,
      this.pageSize.valueChanges,
    ).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(() => this.load(1));

    this.loadLookups();
    this.load(savedQuery?.page);
  }

  load(page = this.listQuery()?.page ?? 1): void {
    const query: ProductListQuery = {
      search: this.search.value.trim(), completion: this.completion.value,
      sortBy: this.sortBy(), descending: this.descending(), page, pageSize: this.pageSize.value,
    };
    this.rememberListQuery(query);
    this.loading.set(true);
    this.loadError.set('');
    this.pageRequests.next(query);
  }

  private rememberListQuery(query: ProductListQuery): void {
    this.listQuery.set(query);
    // Update this list visit so the browser's Back button restores the same settings.
    this.location.replaceState(this.location.path(true), '', {
      ...(this.location.getState() as object | null),
      ...this.listNavigationState(),
    });
  }

  sortProducts(column: ProductSort): void {
    this.descending.set(this.sortBy() === column && !this.descending());
    this.sortBy.set(column);
    this.load(1);
  }

  loadLookups(): void {
    this.loadingLookups.set(true);
    this.lookupError.set('');
    this.service.lookups().pipe(
      takeUntilDestroyed(this.destroyRef),
      finalize(() => this.loadingLookups.set(false)),
    ).subscribe({
      next: lookups => {
        this.categories.set(lookups.categories);
        this.productTypes.set(lookups.productTypes);
        this.departments.set(lookups.departments);
        this.sizeGroups.set(lookups.sizeGroups);
        this.garmentStyles.set(lookups.garmentStyles);
        this.patterns.set(lookups.patterns);
        this.materials.set(lookups.materials);
        this.closureTypes.set(lookups.closureTypes);
        this.necklinesCollars.set(lookups.necklinesCollars);
        this.sleeveStyles.set(lookups.sleeveStyles);
        this.seasons.set(lookups.seasons);
        this.occasions.set(lookups.occasions);
      },
      error: () => this.lookupError.set('Could not load the product form options.'),
    });
  }
  openForm(row: ProductListItem | null = null): void {
    this.actionError.set('');
    this.editing.set(row);
    const item = row?.product;
    // Reset to the controls' defaults for Add, and keep the saved value when locked.
    this.form.reset(item ? {
      ...item,
      departmentId: item.departmentId ?? 0,
      sizeGroupId: { value: item.sizeGroupId, disabled: this.sizedVariantCount() > 0 },
    } : { sizeGroupId: { value: null, disabled: false } });
    this.formOpen.set(true);
  }
  closeForm(): void { this.formOpen.set(false); this.actionError.set(''); }
  saveProduct(manageImages = false): void {
    if (this.saving()) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.actionError.set('Check the highlighted product fields.');
      this.host.nativeElement.querySelector<HTMLElement>('.product-form [formControlName].ng-invalid')?.focus();
      return;
    }

    this.actionError.set('');
    const request = this.cleanRequest(this.form.getRawValue());
    this.saving.set(true);
    const item = this.editing()?.product;
    const operation = item ? this.service.update(item.id, request).pipe(map(() => item.id))
      : this.service.create(request).pipe(map(created => created.id));
    operation.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: id => {
        this.closeForm();
        if (manageImages) {
          void this.router.navigate(['/admin/products/images'], {
            queryParams: { productId: id },
            state: this.listNavigationState(),
          });
        } else { this.load(); }
      },
      error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not save the product.'),
    });
  }
  deleteProduct(item: Product): void { if (this.saving()) return; this.saving.set(true); this.service.delete(item.id).pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => this.load(), error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not delete the product.') }); }
  statusLabel(status: number): string { return this.statuses.find(item => item.value === status)?.label ?? 'Unknown'; }
  private cleanRequest(value: ReturnType<typeof this.form.getRawValue>): ProductRequest { return { ...value, styleCode: this.clean(value.styleCode), slug: value.slug.trim(), name: value.name.trim(), explain1: this.clean(value.explain1), explain2: this.clean(value.explain2), description1: this.clean(value.description1), description2: this.clean(value.description2) }; }
  private clean(value: string | null): string | null { return value?.trim() || null; }
}
