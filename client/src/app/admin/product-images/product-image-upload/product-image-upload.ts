import { HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Component, computed, DestroyRef, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { concatMap, filter, from, take, tap } from 'rxjs';
import { PRODUCT_IMAGE_TYPES, ProductImageType, type ProductImageColor } from '../product-images.models';
import { ProductImagesService } from '../product-images.service';

interface PendingImage {
  id: number;
  file: File;
  previewUrl: string;
  imageType: ProductImageType;
  colorId: number | null;
  altText: string;
  uncertain: boolean;
}

const MAX_FILES = 4;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

@Component({
  selector: 'app-product-image-upload',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './product-image-upload.html',
  styleUrl: './product-image-upload.css',
})
export class ProductImageUpload {
  private readonly service = inject(ProductImagesService);
  private readonly destroyRef = inject(DestroyRef);
  private nextId = 0;
  readonly productId = input.required<number>();
  readonly colors = input.required<readonly ProductImageColor[]>();
  readonly remainingSlots = input.required<number>();
  readonly maxFiles = computed(() => Math.min(MAX_FILES, Math.max(0, this.remainingSlots())));
  readonly preferredColorId = input<number | null>(null);
  readonly disabled = input(false);
  readonly closed = output<void>();
  readonly busyChange = output<boolean>();
  readonly refreshRequested = output<void>();

  readonly imageTypes = PRODUCT_IMAGE_TYPES;
  readonly pending = signal<PendingImage[]>([]);
  readonly uploading = signal(false);
  readonly dragOver = signal(false);
  readonly selectionError = signal('');
  readonly uploadError = signal('');
  readonly uploadNotice = signal('');
  readonly batchTotal = signal(0);
  readonly completed = signal(0);
  readonly activeId = signal<number | null>(null);
  readonly currentFile = signal('');
  readonly currentPercent = signal<number | null>(null);
  readonly hasUncertain = computed(() => this.pending().some(item => item.uncertain));
  readonly canUpload = computed(() => !this.disabled() && !this.uploading()
    && this.pending().length > 0 && this.pending().length <= this.maxFiles() && !this.hasUncertain()
    && this.pending().every(item => item.altText.length <= 250
      && (item.colorId === null || this.colors().some(color => color.id === item.colorId))));

  constructor() {
    this.destroyRef.onDestroy(() => this.releasePreviews());
  }

  fileSelected(event: Event): void {
    const target = event.target as HTMLInputElement;
    if (target.files) this.addFiles(Array.from(target.files));
    target.value = ''; // Allow selection of the same file after removal.
  }

  onDragOver(event: DragEvent): void {
    event.preventDefault();
    if (!this.uploading() && !this.disabled()) this.dragOver.set(true);
  }

  onDragLeave(): void { this.dragOver.set(false); }

  onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragOver.set(false);
    if (event.dataTransfer?.files) this.addFiles(Array.from(event.dataTransfer.files));
  }

  addFiles(files: readonly File[]): void {
    if (this.uploading() || this.disabled()) return;
    const errors: string[] = [];
    const items = [...this.pending()];
    const preferred = this.preferredColorId();
    const available = this.colors();
    const colorId = preferred !== null && available.some(color => color.id === preferred)
      ? preferred : null;

    for (const file of files) {
      if (items.length >= this.maxFiles()) {
        errors.push(`You can select up to ${this.maxFiles()} photos with the current gallery capacity.`);
        break;
      }
      const accepted = ALLOWED_MIME_TYPES.includes(file.type)
        || (!file.type && /\.(jpe?g|png|webp)$/i.test(file.name));
      if (!accepted) {
        errors.push(`${file.name}: choose a JPG, PNG or WebP image.`);
        continue;
      }
      if (file.size === 0 || file.size > MAX_FILE_BYTES) {
        errors.push(`${file.name}: each image must be nonempty and no larger than 10 MB.`);
        continue;
      }
      if (items.some(item => item.file.name === file.name && item.file.size === file.size && item.file.lastModified === file.lastModified)) {
        errors.push(`${file.name}: already selected.`);
        continue;
      }
      items.push({ id: ++this.nextId, file, previewUrl: URL.createObjectURL(file),
        imageType: ProductImageType.Other, colorId, altText: '', uncertain: false });
    }
    this.pending.set(items);
    this.selectionError.set(errors.join(' '));
    if (files.length) this.uploadNotice.set('');
  }

  updateItem(id: number, change: Partial<Pick<PendingImage, 'colorId' | 'imageType' | 'altText'>>): void {
    if (this.uploading()) return;
    this.pending.update(items => items.map(item => item.id === id ? { ...item, ...change } : item));
  }

  removeItem(id: number): void {
    if (this.uploading()) return;
    const item = this.pending().find(photo => photo.id === id);
    if (item) URL.revokeObjectURL(item.previewUrl);
    this.pending.update(items => items.filter(photo => photo.id !== id));
    this.selectionError.set('');
    if (!this.hasUncertain()) this.uploadError.set('');
  }

  close(): void {
    if (this.uploading()) return;
    this.releasePreviews();
    this.pending.set([]);
    this.closed.emit();
  }

  upload(): void {
    if (!this.canUpload()) return;
    const productId = this.productId();
    const batch = [...this.pending()];
    this.batchTotal.set(batch.length);
    this.completed.set(0);
    this.currentPercent.set(null);
    this.selectionError.set('');
    this.uploadError.set('');
    this.uploadNotice.set('');
    this.uploading.set(true);
    this.busyChange.emit(true);

    // Send sequential requests so each photo has its own color, type and alt text.
    // Separate responses also let us keep confirmed successes out of any retry.
    from(batch).pipe(
      concatMap(item => {
        this.activeId.set(item.id);
        this.currentFile.set(item.file.name);
        this.currentPercent.set(null);
        return this.service.upload(productId, {
          files: [item.file], colorId: item.colorId, imageType: item.imageType, altText: item.altText,
        }).pipe(
          tap(event => {
            if (event.type === HttpEventType.UploadProgress && event.total) {
              this.currentPercent.set(Math.min(100, Math.round(100 * event.loaded / event.total)));
            }
            if (event.type === HttpEventType.Response) {
              URL.revokeObjectURL(item.previewUrl);
              this.pending.update(items => items.filter(photo => photo.id !== item.id));
              this.completed.update(count => count + 1);
            }
          }),
          filter(event => event.type === HttpEventType.Response),
          take(1),
        );
      }),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe({
      complete: () => {
        // takeUntilDestroyed can also complete the stream on navigation.
        if (this.destroyRef.destroyed) return;
        this.uploadNotice.set(`${this.completed()} ${this.completed() === 1 ? 'photo' : 'photos'} uploaded successfully.`);
        this.finishBatch();
      },
      error: (error: HttpErrorResponse) => {
        const current = this.currentFile();
        const uncertain = !error.status || error.status === 408 || error.status >= 500 || (error.status >= 200 && error.status < 300);
        if (uncertain) {
          this.pending.update(items => items.map(item => item.id === this.activeId() ? { ...item, uncertain: true } : item));
          this.uploadError.set(`The result for ${current} is unknown. Check the refreshed gallery before removing it from the queue or selecting it again. Do not retry it automatically.`);
        } else {
          const detail = error.status === 401 ? 'Your session has expired. Sign in again.'
            : error.status === 403 ? 'You do not have permission to upload product images.'
            : typeof error.error?.message === 'string' ? error.error.message : 'Upload failed. Check the image and try again.';
          this.uploadError.set(`${current}: ${detail}`);
        }
        if (this.completed()) this.uploadNotice.set(`${this.completed()} ${this.completed() === 1 ? 'photo was' : 'photos were'} uploaded before the error. Only unconfirmed photos remain in the queue.`);
        this.finishBatch();
      },
    });
  }

  private finishBatch(): void {
    this.activeId.set(null);
    this.uploading.set(false);
    this.busyChange.emit(false);
    this.refreshRequested.emit();
  }

  private releasePreviews(): void {
    for (const item of this.pending()) URL.revokeObjectURL(item.previewUrl);
  }
}
