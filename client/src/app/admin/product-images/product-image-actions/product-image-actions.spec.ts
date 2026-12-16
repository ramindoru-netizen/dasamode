import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { ProductImageType, type ProductImage } from '../product-images.models';
import { ProductImagesService } from '../product-images.service';
import { ProductImageActions } from './product-image-actions';

const photo: ProductImage = {
  id: 7, productId: 2, colorId: 5, colorName: 'Red', colorHexCode: '#FF0000',
  altText: 'Detail', imageType: ProductImageType.Detail, isPrimary: false, sortOrder: 0, isActive: true,
  width: 1086, height: 1448, fileSizeBytes: 1000, contentType: 'image/webp', createdAtUtc: '2026-12-11T12:00:00Z',
  imageUrl: '/api/admin/products/2/images/7/content', thumbnailUrl: '/api/admin/products/2/images/7/content?thumbnail=true',
};

describe('ProductImageActions', () => {
  const update = vi.fn();
  const remove = vi.fn();
  const setPrimary = vi.fn();

  beforeEach(() => {
    update.mockReset().mockReturnValue(of(undefined));
    remove.mockReset().mockReturnValue(of(undefined));
    setPrimary.mockReset().mockReturnValue(of(undefined));
    TestBed.configureTestingModule({ imports: [ProductImageActions], providers: [{ provide: ProductImagesService, useValue: { update, delete: remove, setPrimary } }] });
  });

  function setup(image = photo) {
    const fixture = TestBed.createComponent(ProductImageActions);
    fixture.componentRef.setInput('image', image);
    fixture.componentRef.setInput('productId', 2);
    fixture.componentRef.setInput('colors', [{ id: 3, name: 'Blue', hexCode: '#0000FF' }, { id: 5, name: 'Red', hexCode: '#FF0000' }]);
    fixture.detectChanges();
    // Explicit dialog stubs make DOM tests independent of JSDOM support for the top layer.
    const dialogs = Array.from(fixture.nativeElement.querySelectorAll('dialog')) as HTMLDialogElement[];
    for (const dialog of dialogs) {
      Object.defineProperty(dialog, 'showModal', { value: () => dialog.setAttribute('open', ''), configurable: true });
      Object.defineProperty(dialog, 'close', { value: () => { dialog.removeAttribute('open'); dialog.dispatchEvent(new Event('close')); }, configurable: true });
    }
    return { fixture, component: fixture.componentInstance, dialogs };
  }

  it('loads the existing metadata and saves the corrected values for the selected image', () => {
    const { component, dialogs, fixture } = setup();
    const changed = vi.fn();
    component.changed.subscribe(changed);
    fixture.nativeElement.querySelector('.edit-button').click();
    expect(dialogs[0].open).toBe(true);
    expect(component.draft()).toEqual({ colorId: 5, imageType: ProductImageType.Detail, altText: 'Detail', isActive: true });
    component.updateDraft({ colorId: 3, imageType: ProductImageType.Back, altText: ' Blue blouse back ', isActive: false });
    component.saveEdit();
    expect(update).toHaveBeenCalledWith(2, 7, { colorId: 3, imageType: ProductImageType.Back, altText: 'Blue blouse back', isActive: false });
    expect(dialogs[0].open).toBe(false);
    expect(changed).toHaveBeenCalledWith('Photo updated.');
  });

  it('requires explicit delete confirmation and does not delete after cancel', () => {
    const { component, dialogs } = setup();
    const changed = vi.fn();
    component.changed.subscribe(changed);
    component.openDelete();
    expect(dialogs[1].open).toBe(true);
    expect(remove).not.toHaveBeenCalled();
    component.cancelDialog('delete');
    expect(remove).not.toHaveBeenCalled();
    component.openDelete();
    component.confirmDelete();
    expect(remove).toHaveBeenCalledWith(2, 7);
    expect(changed).toHaveBeenCalledWith('Photo deleted.');
    expect(dialogs[1].open).toBe(false);
  });

  it('keeps the dialog open after a rejected deletion and lets the user cancel', () => {
    remove.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 409, error: { message: 'Gallery changed.' } })));
    const { component, dialogs } = setup();
    component.openDelete();
    component.confirmDelete();
    expect(component.error()).toBe('Gallery changed.');
    expect(dialogs[1].open).toBe(true);
    expect(component.saving()).toBe(false);
    component.cancelDialog('delete');
    expect(dialogs[1].open).toBe(false);
  });

  it('does not allow a second deletion while the first request is running and locks retries on unknown results', () => {
    const response = new Subject<void>();
    remove.mockReturnValueOnce(response);
    const { component, dialogs } = setup();
    component.openDelete();
    component.confirmDelete();
    component.confirmDelete();
    component.cancelDialog('delete');
    expect(remove).toHaveBeenCalledTimes(1);
    expect(dialogs[1].open).toBe(true);
    response.error(new HttpErrorResponse({ status: 0 }));
    component.confirmDelete();
    expect(remove).toHaveBeenCalledTimes(1);
    expect(component.needsRefresh()).toBe(true);
    component.cancelDialog('delete');
    expect(dialogs[1].open).toBe(false);
    expect(component.error()).toContain('Refresh the gallery');
  });

  it('allows setting a new active cover but not an inactive photo or the current cover', () => {
    const { component, fixture } = setup();
    component.setCover();
    expect(setPrimary).toHaveBeenCalledWith(2, 7);
    fixture.componentRef.setInput('image', { ...photo, isActive: false });
    component.setCover();
    fixture.componentRef.setInput('image', { ...photo, isPrimary: true });
    component.setCover();
    expect(setPrimary).toHaveBeenCalledTimes(1);
  });

  it('requires an available color before saving and blocks a different product or disabled actions', () => {
    const { component, fixture } = setup();
    component.openEdit();
    component.updateDraft({ colorId: 99 });
    expect(component.canSave()).toBe(false);
    component.saveEdit();
    expect(update).not.toHaveBeenCalled();
    component.cancelDialog('edit');
    fixture.componentRef.setInput('disabled', true);
    component.openDelete();
    expect(component.mode()).toBe(null);
    fixture.componentRef.setInput('disabled', false);
    fixture.componentRef.setInput('productId', 3);
    component.openDelete();
    expect(component.mode()).toBe(null);
  });
});
