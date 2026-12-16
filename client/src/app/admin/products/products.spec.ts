import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Subject, of, throwError } from 'rxjs';
import { Products } from './products';
import { ProductsService, type Product, type ProductPage } from './products.service';

describe('Products', () => {
  const product = { id: 42, name: 'Blouse', styleCode: 'BL-042', slug: 'blouse', categoryId: 1, productTypeId: 1, departmentId: 1, sizeGroupId: 2, status: 0 } as Product;
  const listing: ProductPage = {
    items: [{ product, departmentName: 'Women', variantCount: 2, imageCount: 0, sizeGroupName: 'Letter sizes', sizedVariantCount: 1 }],
    page: 1, pageSize: 10, totalCount: 23,
  };
  const listPage = vi.fn();
  const create = vi.fn();
  const update = vi.fn();
  beforeEach(() => {
    listPage.mockReset().mockReturnValue(of(listing));
    create.mockReset().mockReturnValue(of(product));
    update.mockReset().mockReturnValue(of(undefined));
    const options = [{ id: 1, name: 'Example' }];
    TestBed.configureTestingModule({ imports: [Products], providers: [provideRouter([]), { provide: ProductsService, useValue: {
      listPage, lookups: () => of({ categories: options, productTypes: options, departments: options, sizeGroups: [], garmentStyles: [], patterns: [], materials: [], closureTypes: [], necklinesCollars: [], sleeveStyles: [], seasons: [], occasions: [] }), create, update,
    } }] });
  });
  function setup() {
    const fixture = TestBed.createComponent(Products);
    fixture.detectChanges();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    return { component: fixture.componentInstance, fixture, navigate };
  }
  it('navigates to the new product only after a successful create', () => {
    const { component, navigate } = setup();
    component.openForm();
    component.form.patchValue({ name: 'Blouse', slug: 'blouse', categoryId: 1, productTypeId: 1, departmentId: 1 });
    component.saveProduct(true);
    expect(create).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith(['/admin/products/images'], {
      queryParams: { productId: 42 }, state: component.listNavigationState(),
    });
  });
  it('does not navigate when create fails', () => {
    create.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409 })));
    const { component, navigate } = setup();
    component.openForm();
    component.form.patchValue({ name: 'Blouse', slug: 'blouse', categoryId: 1, productTypeId: 1, departmentId: 1 });
    component.saveProduct(true);
    expect(navigate).not.toHaveBeenCalled();
    expect(component.formOpen()).toBe(true);
  });
  it('opens the existing product gallery after saving an edit', () => {
    const { component, navigate } = setup();
    component.openForm(listing.items[0]);
    component.saveProduct(true);
    expect(update).toHaveBeenCalledWith(42, expect.objectContaining({ name: 'Blouse' }));
    expect(navigate).toHaveBeenCalledWith(['/admin/products/images'], {
      queryParams: { productId: 42 }, state: component.listNavigationState(),
    });
  });

  it('locks the saved size group and preserves its value when saving another field', async () => {
    const { component, fixture } = setup();
    const host: HTMLElement = fixture.nativeElement;
    host.querySelector<HTMLButtonElement>('.edit-action')!.click();
    fixture.detectChanges();
    await fixture.whenStable();

    const select = host.querySelector<HTMLSelectElement>('[formControlName="sizeGroupId"]')!;
    expect(select.disabled).toBe(true);
    expect(select.selectedOptions[0].textContent).toContain('Letter sizes (unavailable)');
    expect(host.querySelector('#size-group-lock')?.textContent).toContain('1 variant has a saved size');

    component.form.controls.name.setValue('Everyday Blouse');
    component.saveProduct();
    expect(update).toHaveBeenCalledWith(42, expect.objectContaining({ name: 'Everyday Blouse', sizeGroupId: 2 }));
  });

  it('allows group changes for unsized variants and for new products after a locked edit', () => {
    const { component } = setup();
    const row = listing.items[0];
    component.openForm(row);
    expect(component.form.controls.sizeGroupId.disabled).toBe(true);
    component.closeForm();
    component.openForm({ ...row, sizedVariantCount: 0 });
    expect(component.form.controls.sizeGroupId.enabled).toBe(true);
    component.form.controls.sizeGroupId.setValue(3);
    component.saveProduct();
    expect(update).toHaveBeenCalledWith(42, expect.objectContaining({ sizeGroupId: 3 }));

    component.openForm(row);
    component.closeForm();
    component.openForm();
    expect(component.form.controls.sizeGroupId.enabled).toBe(true);
    expect(component.form.controls.sizeGroupId.value).toBeNull();
  });

  it('sorts both directions and sends the selected sort and filter on the next page', () => {
    const { component } = setup();
    component.sortProducts('category');
    expect(listPage).toHaveBeenLastCalledWith(expect.objectContaining({ sortBy: 'category', descending: false, page: 1 }));
    component.sortProducts('category');
    component.completion.setValue('missingImages');
    component.load(2);
    expect(listPage).toHaveBeenLastCalledWith(expect.objectContaining({
      sortBy: 'category', descending: true, completion: 'missingImages', page: 2,
    }));

    component.pageSize.setValue(25);
    expect(listPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, pageSize: 25 }));
  });

  it('ignores an older page result after a new filter request', () => {
    const { component } = setup();
    const older = new Subject<ProductPage>();
    listPage.mockReturnValueOnce(older);
    component.load(2);

    const latest: ProductPage = { ...listing, items: [], totalCount: 0 };
    listPage.mockReturnValueOnce(of(latest));
    component.completion.setValue('complete');
    older.next({ ...listing, page: 2 });

    expect(component.result()).toBe(latest);
    expect(component.loading()).toBe(false);
  });
});
