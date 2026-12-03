import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { GarmentStylesService, type GarmentStyle } from './garment-styles.service';

@Component({
  selector: 'app-garment-styles',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './garment-styles.html',
  styleUrl: './garment-styles.css',
})
export class GarmentStyles implements OnInit {
  private readonly service = inject(GarmentStylesService);

  readonly garmentStyles = signal<GarmentStyle[]>([]);
  readonly garmentStyleToDelete = signal<GarmentStyle | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<GarmentStyle | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadGarmentStyles();
  }

  loadGarmentStyles(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (garmentStyles) => this.garmentStyles.set(garmentStyles),
        error: () => this.loadError.set('Could not load garment style.'),
      });
  }

  openForm(garmentStyle: GarmentStyle | null = null): void {
    this.actionError.set('');
    this.editing.set(garmentStyle);
    this.form.reset({
      name: garmentStyle?.name ?? '',
      isActive: garmentStyle?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveGarmentStyle(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a garment style name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const garmentStyle = this.editing();
    const request = garmentStyle
      ? this.service.update(garmentStyle.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadGarmentStyles();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the garment style.');
      },
    });
  }

  deleteGarmentStyle(garmentStyle: GarmentStyle): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(garmentStyle.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadGarmentStyles(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the garment style.');
        },
      });
  }
}
