import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, DestroyRef, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { type Observable } from 'rxjs';
import { PRODUCT_IMAGE_TYPES, ProductImageType, type ProductImage, type ProductImageColor, type UpdateProductImageRequest } from '../product-images.models';
import { ProductImagesService } from '../product-images.service';

type Action = 'edit' | 'delete' | 'cover';

@Component({
  selector: 'app-product-image-actions',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './product-image-actions.html',
  styleUrl: './product-image-actions.css',
})
export class ProductImageActions {
  private readonly service = inject(ProductImagesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly editDialog = viewChild.required<ElementRef<HTMLDialogElement>>('editDialog');
  private readonly deleteDialog = viewChild.required<ElementRef<HTMLDialogElement>>('deleteDialog');

  readonly image = input.required<ProductImage>();
  readonly productId = input.required<number>();
  readonly colors = input.required<readonly ProductImageColor[]>();
  readonly disabled = input(false);
  readonly busyChange = output<boolean>();
  readonly changed = output<string>();

  readonly imageTypes = PRODUCT_IMAGE_TYPES;
  readonly mode = signal<Action | null>(null);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly needsRefresh = signal(false);
  readonly draft = signal<UpdateProductImageRequest>({ colorId: null, altText: '', imageType: ProductImageType.Other, isActive: true });
  readonly typeLabel = computed(() => this.imageTypes.find(type => type.value === this.image().imageType)?.label ?? 'Other');
  readonly description = computed(() => this.image().altText.trim() || `${this.typeLabel()} photo (${this.image().colorName || 'shared'})`);
  readonly validColor = computed(() => this.draft().colorId === null || this.colors().some(color => color.id === this.draft().colorId));
  readonly canSave = computed(() => this.mode() === 'edit' && !this.saving() && !this.needsRefresh() && this.validColor()
    && this.draft().altText.length <= 250 && this.imageTypes.some(type => type.value === this.draft().imageType));

  openEdit(): void {
    if (!this.canStart()) return;
    const image = this.image();
    this.draft.set({ colorId: image.colorId, altText: image.altText, imageType: image.imageType, isActive: image.isActive });
    this.openDialog('edit');
  }

  openDelete(): void {
    if (!this.canStart()) return;
    this.openDialog('delete');
  }

  updateDraft(change: Partial<UpdateProductImageRequest>): void {
    if (!this.saving()) this.draft.update(draft => ({ ...draft, ...change }));
  }

  saveEdit(): void {
    if (!this.canSave()) return;
    const request = { ...this.draft(), altText: this.draft().altText.trim() };
    this.perform(this.service.update(this.productId(), this.image().id, request), 'Photo updated.');
  }

  confirmDelete(): void {
    if (this.mode() !== 'delete' || this.saving() || this.needsRefresh()) return;
    this.perform(this.service.delete(this.productId(), this.image().id), 'Photo deleted.');
  }

  setCover(): void {
    if (!this.canStart() || !this.image().isActive || this.image().isPrimary) return;
    this.begin('cover');
    this.perform(this.service.setPrimary(this.productId(), this.image().id), 'Cover photo updated.');
  }

  cancelDialog(action: 'edit' | 'delete'): void {
    if (this.saving() || this.mode() !== action) return;
    this.closeDialog(action);
    this.unlock();
    if (!this.needsRefresh()) this.error.set('');
  }

  onCancel(event: Event, action: 'edit' | 'delete'): void {
    event.preventDefault();
    this.cancelDialog(action);
  }

  onClose(action: 'edit' | 'delete'): void {
    // Handle native dialog dismissal without double-unlocking a completed action.
    if (this.mode() === action && !this.saving()) {
      this.unlock();
      if (!this.needsRefresh()) this.error.set('');
    }
  }

  private canStart(): boolean {
    return !this.disabled() && !this.saving() && !this.needsRefresh() && this.mode() === null && this.image().productId === this.productId();
  }

  private begin(action: Action): void {
    this.error.set('');
    this.mode.set(action);
    this.busyChange.emit(true);
  }

  private openDialog(action: 'edit' | 'delete'): void {
    this.begin(action);
    this.dialog(action).showModal();
  }

  private dialog(action: 'edit' | 'delete'): HTMLDialogElement {
    return (action === 'edit' ? this.editDialog() : this.deleteDialog()).nativeElement;
  }

  private closeDialog(action: 'edit' | 'delete'): void {
    const dialog = this.dialog(action);
    if (dialog.open) dialog.close();
  }

  private unlock(): void {
    this.mode.set(null);
    this.busyChange.emit(false);
  }

  private perform(request: Observable<void>, success: string): void {
    this.saving.set(true);
    this.error.set('');
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: () => {
        const action = this.mode();
        this.saving.set(false);
        if (action === 'edit' || action === 'delete') this.closeDialog(action);
        this.unlock();
        this.changed.emit(success);
      },
      error: (error: HttpErrorResponse) => {
        this.saving.set(false);
        this.needsRefresh.set(error.status === 0 || error.status === 408 || error.status >= 500);
        this.error.set(this.errorMessage(error));
        if (this.mode() === 'cover') this.unlock();
      },
    });
  }

  private errorMessage(error: HttpErrorResponse): string {
    if (error.status === 401) return 'Your session has expired. Sign in again.';
    if (error.status === 403) return 'You do not have permission to perform this action.';
    if (this.needsRefresh()) return 'Could not confirm the result. Refresh the gallery before trying again (close any open dialog first).';
    return typeof error.error?.message === 'string' ? error.error.message : 'Could not complete this action. Please try again.';
  }
}
