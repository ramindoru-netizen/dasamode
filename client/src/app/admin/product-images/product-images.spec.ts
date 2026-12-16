import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { of, Subject, throwError } from 'rxjs';
import { ProductsService, type Product } from '../products/products.service';
import { ProductImages } from './product-images';
import { ProductImageType, type ProductImage } from './product-images.models';
import { ProductImagesService } from './product-images.service';

const productA = { id: 2, name: 'Linen Button-Front Blouse', styleCode: 'BL-001' } as Product;
const productB = { id: 3, name: 'Cotton Shirt', styleCode: 'SH-001' } as Product;
function photo(id: number, colorId: number | null, sortOrder: number): ProductImage {
  return {
    id, productId: 2, colorId, colorName: colorId === 3 ? 'Blue' : colorId === 5 ? 'Red' : null,
    colorHexCode: colorId === 3 ? '#0000FF' : colorId === 5 ? '#FF0000' : null,
    altText: 'Photo ' + id, imageType: ProductImageType.Front, isPrimary: id === 1,
    sortOrder, isActive: id !== 2, width: 1086, height: 1448, fileSizeBytes: 1000,
    contentType: 'image/webp', createdAtUtc: '2026-12-10T10:00:00Z',
    imageUrl: `/api/admin/products/2/images/${id}/content`,
    thumbnailUrl: `/api/admin/products/2/images/${id}/content?thumbnail=true`,
  };
}

describe('ProductImages gallery', () => {
  const list = vi.fn();
  const colors = vi.fn();
  const products = vi.fn();
  const getLimit = vi.fn();
  const updateLimit = vi.fn();

  beforeEach(() => {
    getLimit.mockReset().mockReturnValue(of({ imageLimit: 4 }));
    updateLimit.mockReset().mockReturnValue(of(undefined));
    products.mockReset().mockReturnValue(of([productA, productB]));
    list.mockReset().mockReturnValue(of([photo(2, 5, 2), photo(3, null, 1), photo(1, 3, 0)]));
    colors.mockReset().mockReturnValue(of([{ id: 3, name: 'Blue', hexCode: '#0000FF' }, { id: 5, name: 'Red', hexCode: '#FF0000' }]));
    TestBed.configureTestingModule({
      imports: [ProductImages],
      providers: [
        provideRouter([]),
        { provide: ProductsService, useValue: { list: products } },
        { provide: ProductImagesService, useValue: { list, colors, getLimit, updateLimit } },
      ],
    });
  });

  it('keeps the initial product unselected and disables uploads until explicitly selected', async () => {
    const fixture = TestBed.createComponent(ProductImages);
    fixture.detectChanges();
    await fixture.whenStable();
    const component = fixture.componentInstance;
    expect(component.selectedProductId()).toBe(null);
    expect(list).not.toHaveBeenCalled();
    expect(component.canUpload()).toBe(false);
    expect(Array.from(fixture.nativeElement.querySelectorAll('button')).some((button: any) => button.textContent.includes('Upload photos') && button.disabled)).toBe(true);
    component.openUpload();
    expect(component.uploadOpen()).toBe(false);
  });

  it('orders explicitly selected gallery images and renders the correct cover and thumbnail', async () => {
    const fixture = TestBed.createComponent(ProductImages);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectProduct(2);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(component.selectedProductId()).toBe(2);
    expect(list).toHaveBeenCalledWith(2);
    expect(component.images().map(image => image.id)).toEqual([1, 3, 2]);
    expect(component.activeCount()).toBe(2);
    const cards = fixture.nativeElement.querySelectorAll('.image-card');
    expect(cards.length).toBe(3);
    expect(cards[0].querySelector('.cover-badge').textContent).toBe('Cover');
    expect(cards[0].querySelector('img').getAttribute('src')).toBe('/api/admin/products/2/images/1/content?thumbnail=true');
  });

  it('includes shared photos in a selected color and filters shared images separately', () => {
    const fixture = TestBed.createComponent(ProductImages);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectProduct(2);
    component.colorFilter.set('3');
    expect(component.visibleImages().map(image => image.id)).toEqual([1, 3]);
    component.colorFilter.set('shared');
    expect(component.visibleImages().map(image => image.id)).toEqual([3]);
    component.colorFilter.set('all');
    expect(component.visibleImages().length).toBe(3);
  });

  it('does not render a stale gallery when the product changes during a request', () => {
    const first = new Subject<ProductImage[]>();
    const second = new Subject<ProductImage[]>();
    list.mockImplementation((id: number) => id === 2 ? first : second);
    const fixture = TestBed.createComponent(ProductImages);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectProduct(2);
    component.selectProduct(3);
    first.next([photo(1, 3, 0)]);
    first.complete();
    second.next([]);
    second.complete();
    expect(component.selectedProductId()).toBe(3);
    expect(component.images()).toEqual([]);
    expect(component.galleryLoading()).toBe(false);
  });

  it('shows permission errors and supports retry', () => {
    list.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403 })));
    const fixture = TestBed.createComponent(ProductImages);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectProduct(2);
    expect(component.galleryError()).toContain('permission');
    component.loadGallery();
    expect(component.galleryError()).toBe('');
    expect(component.images().length).toBe(3);
  });

  it('counts all images including inactive and filtered ones, prevents uploads at capacity, and saves a higher limit', () => {
    getLimit.mockReturnValue(of({ imageLimit: 2 })); // Existing product over capacity.
    const fixture = TestBed.createComponent(ProductImages);
    fixture.detectChanges();
    const component = fixture.componentInstance;
    component.selectProduct(2);
    component.colorFilter.set('3');
    expect(component.images().length).toBe(3);
    expect(component.visibleImages().length).toBe(2);
    expect(component.remainingSlots()).toBe(0);
    component.openUpload();
    expect(component.uploadOpen()).toBe(false);
    component.draftImageLimit.set(1);
    expect(component.canSaveLimit()).toBe(false);
    component.draftImageLimit.set(5);
    expect(component.canSaveLimit()).toBe(true);
    component.saveLimit();
    expect(updateLimit).toHaveBeenCalledWith(2, 5);
    expect(component.remainingSlots()).toBe(2);
    expect(component.canUpload()).toBe(true);
  });

  it('selects a valid product only when a deliberate product-specific navigation provides its ID', () => {
    TestBed.overrideProvider(ActivatedRoute, { useValue: { snapshot: { queryParamMap: convertToParamMap({ productId: '3' }) } } });
    const fixture = TestBed.createComponent(ProductImages);
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedProductId()).toBe(3);
    expect(list).toHaveBeenCalledWith(3);
  });
});
