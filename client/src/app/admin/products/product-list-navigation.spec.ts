import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { ProductImages } from '../product-images/product-images';
import { ProductImagesService } from '../product-images/product-images.service';
import { Products } from './products';
import { ProductsService, type Product, type ProductListQuery } from './products.service';

describe('Products and Product Images navigation', () => {
  const listUrl = '/admin/products/manage';
  const imagesUrl = '/admin/products/images';
  const product = { id: 42, name: 'Linen Blouse', styleCode: 'BL-042', status: 0 } as Product;
  const listPage = vi.fn((query: ProductListQuery) => of({
    items: [{ product, departmentName: 'Women', variantCount: 1, imageCount: 0, sizeGroupName: null, sizedVariantCount: 0 }],
    page: query.page,
    pageSize: query.pageSize,
    totalCount: 60,
  }));

  beforeEach(() => {
    listPage.mockClear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/products/manage', component: Products },
          { path: 'admin/products/images', component: ProductImages },
        ]),
        { provide: ProductsService, useValue: {
          listPage, list: () => of([product]),
          lookups: () => of({
            categories: [], productTypes: [], departments: [], sizeGroups: [], garmentStyles: [],
            patterns: [], materials: [], closureTypes: [], necklinesCollars: [], sleeveStyles: [],
            seasons: [], occasions: [],
          }),
        } },
        { provide: ProductImagesService, useValue: {
          list: () => of([]), colors: () => of([]), getLimit: () => of({ imageLimit: 4 }),
        } },
      ],
    });
  });

  it('restores search, filter, sort and paging through the gallery link and browser history', async () => {
    const harness = await RouterTestingHarness.create();
    const router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    const list = await harness.navigateByUrl(listUrl, Products);
    list.search.setValue('Linen');
    await vi.waitFor(() => expect(listPage).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'Linen' })));
    list.completion.setValue('missingImages');
    list.sortProducts('styleCode');
    list.sortProducts('styleCode');
    list.pageSize.setValue(25);
    list.load(2);
    const savedQuery = {
      search: 'Linen', completion: 'missingImages', sortBy: 'styleCode', descending: true, page: 2, pageSize: 25,
    };

    const openImages = () => {
      harness.detectChanges();
      harness.routeNativeElement!.querySelector<HTMLButtonElement>('button[aria-label="Images for Linen Blouse"]')!.click();
    };
    openImages();
    await vi.waitFor(() => expect(router.url).toBe(`${imagesUrl}?productId=42`));
    harness.detectChanges();
    expect(harness.routeNativeElement!.textContent).toContain('Linen Blouse');

    listPage.mockClear();
    harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a.back-link')!.click();
    await vi.waitFor(() => expect(listPage).toHaveBeenLastCalledWith(savedQuery));
    expect(router.url).toBe(listUrl);
    harness.detectChanges();
    expect(harness.routeNativeElement!.querySelector<HTMLInputElement>('input[type="search"]')!.value).toBe('Linen');
    expect(harness.routeNativeElement!.textContent).toContain('Page 2 of 3');

    openImages();
    await vi.waitFor(() => expect(router.url).toBe(`${imagesUrl}?productId=42`));
    listPage.mockClear();
    TestBed.inject(Location).back();
    await vi.waitFor(() => expect(listPage).toHaveBeenLastCalledWith(savedQuery));
    expect(router.url).toBe(listUrl);
  });

  it('returns a standalone gallery visit to the default Products list', async () => {
    const harness = await RouterTestingHarness.create(imagesUrl);
    expect(harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a.back-link')!.getAttribute('href')).toBe(listUrl);
    harness.routeNativeElement!.querySelector<HTMLAnchorElement>('a.back-link')!.click();
    await vi.waitFor(() => expect(listPage).toHaveBeenLastCalledWith({
      search: '', completion: 'all', sortBy: 'name', descending: false, page: 1, pageSize: 10,
    }));
  });
});
