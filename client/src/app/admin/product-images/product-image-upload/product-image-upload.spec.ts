import { HttpErrorResponse, HttpEventType, HttpResponse, type HttpEvent } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { ProductImageType, type ProductImage } from '../product-images.models';
import { ProductImagesService } from '../product-images.service';
import { ProductImageUpload } from './product-image-upload';

function photo(name: string): File { return new File(['example'], name, { type: 'image/png' }); }

describe('ProductImageUpload', () => {
  const upload = vi.fn();
  const revoke = vi.fn();
  let counter = 0;
  const create = vi.fn(() => `blob:preview-${++counter}`);
  beforeEach(() => {
    upload.mockReset();
    revoke.mockClear();
    create.mockClear();
    vi.stubGlobal('URL', class extends URL {
      static override createObjectURL = create;
      static override revokeObjectURL = revoke;
    });
    TestBed.configureTestingModule({ imports: [ProductImageUpload], providers: [{ provide: ProductImagesService, useValue: { upload } }] });
  });
  afterEach(() => vi.unstubAllGlobals());

  function setup() {
    const fixture = TestBed.createComponent(ProductImageUpload);
    fixture.componentRef.setInput('productId', 2);
    fixture.componentRef.setInput('colors', [{ id: 3, name: 'Blue', hexCode: '#68b5ed' }]);
    fixture.componentRef.setInput('preferredColorId', 3);
    fixture.componentRef.setInput('remainingSlots', 4);
    fixture.detectChanges();
    return fixture;
  }

  it('validates file type, size, duplicates and limits, then releases removed previews', () => {
    const component = setup().componentInstance;
    const a = photo('a.png');
    component.addFiles([new File(['invalid'], 'a.pdf', { type: 'application/pdf' }), new File([], 'empty.png', { type: 'image/png' }), a, a, photo('b.png'), photo('c.png'), photo('d.png'), photo('e.png')]);
    expect(component.pending().length).toBe(4);
    expect(component.pending()[0].colorId).toBe(3);
    expect(component.selectionError()).toContain('JPG, PNG or WebP');
    expect(component.selectionError()).toContain('nonempty');
    expect(component.selectionError()).toContain('already selected');
    expect(component.selectionError()).toContain('up to 4');
    const item = component.pending()[0];
    component.removeItem(item.id);
    expect(revoke).toHaveBeenCalledWith(item.previewUrl);
    expect(component.pending().length).toBe(3);
  });

  it('uploads one file at a time with independent metadata and reports upload progress', () => {
    const fixture = setup();
    const component = fixture.componentInstance;
    const first = new Subject<HttpEvent<ProductImage[]>>();
    const second = new Subject<HttpEvent<ProductImage[]>>();
    upload.mockReturnValueOnce(first).mockReturnValueOnce(second);
    const refresh = vi.fn();
    component.refreshRequested.subscribe(refresh);
    const a = photo('back.png'); const b = photo('model.png');
    component.addFiles([a, b]);
    component.updateItem(component.pending()[0].id, { imageType: ProductImageType.Back, altText: 'Back view' });
    component.updateItem(component.pending()[1].id, { imageType: ProductImageType.Model, colorId: null });
    component.upload();
    expect(upload).toHaveBeenCalledTimes(1);
    expect(upload).toHaveBeenCalledWith(2, { files: [a], colorId: 3, imageType: ProductImageType.Back, altText: 'Back view' });
    first.next({ type: HttpEventType.UploadProgress, loaded: 25, total: 100 });
    expect(component.currentPercent()).toBe(25);
    first.next(new HttpResponse({ body: [], status: 201 }));
    expect(upload).toHaveBeenCalledWith(2, { files: [b], colorId: null, imageType: ProductImageType.Model, altText: '' });
    second.next(new HttpResponse({ body: [], status: 201 }));
    expect(component.pending()).toEqual([]);
    expect(component.uploadNotice()).toContain('2 photos uploaded successfully');
    expect(component.uploading()).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('retains only unconfirmed items after a rejected photo', () => {
    const component = setup().componentInstance;
    const first = new Subject<HttpEvent<ProductImage[]>>();
    const second = new Subject<HttpEvent<ProductImage[]>>();
    upload.mockReturnValueOnce(first).mockReturnValueOnce(second);
    component.addFiles([photo('back.png'), photo('model.png'), photo('detail.png')]);
    component.upload();
    first.next(new HttpResponse({ body: [], status: 201 }));
    second.error(new HttpErrorResponse({ status: 400, error: { message: 'Invalid image.' } }));
    expect(component.pending().map(item => item.file.name)).toEqual(['model.png', 'detail.png']);
    expect(component.uploadError()).toContain('Invalid image.');
    expect(component.uploadNotice()).toContain('1 photo was uploaded');
    expect(component.canUpload()).toBe(true);
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it('blocks automatic retries after an uncertain network outcome', () => {
    const component = setup().componentInstance;
    const first = new Subject<HttpEvent<ProductImage[]>>();
    upload.mockReturnValueOnce(first);
    component.addFiles([photo('back.png'), photo('model.png')]);
    component.upload();
    first.error(new HttpErrorResponse({ status: 0 }));
    expect(component.pending()[0].uncertain).toBe(true);
    expect(component.canUpload()).toBe(false);
    expect(component.uploadError()).toContain('unknown');
    component.removeItem(component.pending()[0].id);
    expect(component.canUpload()).toBe(true);
  });
  it('never queues more than available slots and stops uploading if remaining slots decrease', () => {
    const fixture = setup();
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('remainingSlots', 2);
    component.addFiles([photo('front.png'), photo('back.png'), photo('detail.png')]);
    expect(component.pending().length).toBe(2);
    expect(component.canUpload()).toBe(true);
    fixture.componentRef.setInput('remainingSlots', 1);
    expect(component.canUpload()).toBe(false);
    component.upload();
    expect(upload).not.toHaveBeenCalled();
  });
});
