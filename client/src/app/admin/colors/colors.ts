import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { ColorsService, type Color } from './colors.service';

function normalizeHex(value: string): string | null {
  const digits = value.trim().replace(/^#/, '');
  return /^[0-9a-f]{6}$/i.test(digits) ? `#${digits.toUpperCase()}` : null;
}

@Component({
  selector: 'app-colors',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './colors.html',
  styleUrl: './colors.css',
})
export class Colors implements OnInit {
  private readonly service = inject(ColorsService);

  readonly colors = signal<Color[]>([]);
  readonly colorToDelete = signal<Color | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<Color | null>(null);
  readonly formOpen = signal(false);
  readonly swatches = [
    '#000000', '#404040', '#808080', '#C0C0C0', '#F5F5F5', '#FFFFFF',
    '#800020', '#C62828', '#FF5733', '#E67E22', '#FFBF00', '#FFF176',
    '#4B5320', '#228B22', '#81C784', '#008080', '#40E0D0', '#B2DFDB',
    '#000080', '#1565C0', '#64B5F6', '#4B0082', '#8E24AA', '#CE93D8',
    '#AD1457', '#F06292', '#FFCDD2', '#5D4037', '#B08968', '#F5F5DC',
  ];
  readonly channels = [
    { label: 'Red', offset: 1 },
    { label: 'Green', offset: 3 },
    { label: 'Blue', offset: 5 },
  ];
  readonly draftHex = signal('#000000');
  readonly channelValues = computed(() =>
    this.channels.map(({ offset }) => Number.parseInt(this.draftHex().slice(offset, offset + 2), 16)),
  );

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    hexCode: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, control => normalizeHex(control.value) ? null : { hexFormat: true }],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  get hexPreview(): string | null {
    return normalizeHex(this.form.controls.hexCode.value);
  }

  normalizeHexInput(): void {
    const hex = this.hexPreview;
    if (hex) this.form.controls.hexCode.setValue(hex);
  }

  ngOnInit(): void {
    this.loadColors();
  }

  loadColors(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (colors) => this.colors.set(colors),
        error: () => this.loadError.set('Could not load colors.'),
      });
  }

  openForm(color: Color | null = null): void {
    this.actionError.set('');
    this.editing.set(color);
    this.form.reset({
      name: color?.name ?? '',
      hexCode: color?.hexCode ?? '',
      isActive: color?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  openPalette(dialog: HTMLDialogElement): void {
    this.draftHex.set(this.hexPreview ?? '#000000');
    dialog.showModal();
  }

  adjustChannel(offset: number, value: number): void {
    const pair = value.toString(16).padStart(2, '0').toUpperCase();
    this.draftHex.update(hex => hex.slice(0, offset) + pair + hex.slice(offset + 2));
  }

  selectHex(hex: string, dialog: HTMLDialogElement): void {
    const control = this.form.controls.hexCode;
    control.setValue(hex);
    control.markAsDirty();
    this.actionError.set('');
    dialog.close();
  }

  saveColor(): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    const { name, isActive } = this.form.getRawValue();
    const hexCode = this.hexPreview;
    if (!hexCode) this.form.controls.hexCode.markAsTouched();

    const trimmedName = name.trim();
    if (this.form.controls.name.invalid || !trimmedName) {
      this.actionError.set('Enter a color name of 1 to 100 characters.');
      return;
    }

    if (!hexCode) return;

    this.saving.set(true);

    const color = this.editing();
    const request = color
      ? this.service.update(color.id, {
          name: trimmedName,
          hexCode,
          isActive,
        })
      : this.service.create(trimmedName, hexCode).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadColors();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the color.');
      },
    });
  }

  deleteColor(color: Color): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(color.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadColors(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the color.');
        },
      });
  }
}
