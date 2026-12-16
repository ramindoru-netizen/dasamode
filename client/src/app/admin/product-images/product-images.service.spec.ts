import { HttpEventType, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ProductImageType } from './product-images.models';
import { ProductImagesService } from './product-images.service';

describe('ProductImagesService', () => {
  let service: ProductImagesService;
  let http: HttpTestingController;
  const url = '/api/admin/products/2/images';

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    service = TestBed.inject(ProductImagesService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads gallery and product colors using read requests', () => {
    service.list(2).subscribe(images => expect(images).toEqual([]));
    const list = http.expectOne({ method: 'GET', url });
    expect(list.request.headers.has('X-DasaMode-Request')).toBe(false);
    list.flush([]);

    service.colors(2).subscribe(colors => expect(colors[0].name).toBe('Blue'));
    http.expectOne({ method: 'GET', url: `${url}/colors` }).flush([{ id: 3, name: 'Blue', hexCode: '#0000FF' }]);
  });

  it('uploads the exact multipart form fields and exposes upload progress', () => {
    const file = new File(['sample'], 'front.png', { type: 'image/png' });
    const second = new File(['sample'], 'back.png', { type: 'image/png' });
    let sentProgress = false;
    service.upload(2, { files: [file, second], colorId: 3, altText: ' Blue blouse ', imageType: ProductImageType.Front })
      .subscribe(event => { if (event.type === HttpEventType.UploadProgress) sentProgress = true; });
    const upload = http.expectOne({ method: 'POST', url });
    const form = upload.request.body as FormData;
    expect(form.getAll('Files')).toHaveLength(2);
    expect((form.getAll('Files')[0] as File).name).toBe('front.png');
    expect(form.get('ColorId')).toBe('3');
    expect(form.get('AltText')).toBe('Blue blouse');
    expect(form.get('ImageType')).toBe('1');
    expect(upload.request.headers.get('X-DasaMode-Request')).toBe('1');
    expect(upload.request.headers.has('Content-Type')).toBe(false);
    expect(upload.request.reportUploadProgress).toBe(true);
    upload.event({ type: HttpEventType.UploadProgress, loaded: 12, total: 24 });
    expect(sentProgress).toBe(true);
    upload.flush([], { status: 201, statusText: 'Created' });
  });

  it('omits ColorId for a shared image', () => {
    service.upload(2, { files: [new File(['sample'], 'shared.webp')], colorId: null, altText: '', imageType: ProductImageType.Other }).subscribe();
    const upload = http.expectOne({ method: 'POST', url });
    expect((upload.request.body as FormData).has('ColorId')).toBe(false);
    upload.flush([], { status: 201, statusText: 'Created' });
  });

  it('uses the required security header on all writes and sends the expected JSON', () => {
    const update = { colorId: null, altText: 'Back', imageType: ProductImageType.Back, isActive: false };
    service.update(2, 1, update).subscribe();
    const edit = http.expectOne({ method: 'PUT', url: `${url}/1` });
    expect(edit.request.headers.get('X-DasaMode-Request')).toBe('1');
    expect(edit.request.body).toEqual(update);
    edit.flush(null, { status: 204, statusText: 'No Content' });

    service.reorder(2, [3, 1, 2]).subscribe();
    const reorder = http.expectOne({ method: 'PUT', url: `${url}/reorder` });
    expect(reorder.request.headers.get('X-DasaMode-Request')).toBe('1');
    expect(reorder.request.body).toEqual({ imageIds: [3, 1, 2] });
    reorder.flush(null, { status: 204, statusText: 'No Content' });

    service.setPrimary(2, 3).subscribe();
    const cover = http.expectOne({ method: 'PUT', url: `${url}/3/primary` });
    expect(cover.request.headers.get('X-DasaMode-Request')).toBe('1');
    expect(cover.request.body).toBeNull();
    cover.flush(null, { status: 204, statusText: 'No Content' });

    service.delete(2, 1).subscribe();
    const remove = http.expectOne({ method: 'DELETE', url: `${url}/1` });
    expect(remove.request.headers.get('X-DasaMode-Request')).toBe('1');
    remove.flush(null, { status: 204, statusText: 'No Content' });
  });
  it('gets and updates the per-product limit using the required write header', () => {
    service.getLimit(2).subscribe(data => expect(data.imageLimit).toBe(4));
    http.expectOne({ method: 'GET', url: `${url}/limit` }).flush({ imageLimit: 4 });
    service.updateLimit(2, 6).subscribe();
    const request = http.expectOne({ method: 'PUT', url: `${url}/limit` });
    expect(request.request.body).toEqual({ imageLimit: 6 });
    expect(request.request.headers.get('X-DasaMode-Request')).toBe('1');
    request.flush(null, { status: 204, statusText: 'No Content' });
  });
});
