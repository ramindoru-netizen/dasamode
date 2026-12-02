import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { SleeveStylesService, type SleeveStyle } from './sleeve-styles.service';

@Component({
  selector: 'app-sleeve-styles',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './sleeve-styles.html',
  styleUrl: './sleeve-styles.css',
})
export class SleeveStyles implements OnInit {
  private readonly service = inject(SleeveStylesService);

  readonly sleeveStyles = signal<SleeveStyle[]>([]);
  readonly sleeveStyleToDelete = signal<SleeveStyle | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<SleeveStyle | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadSleeveStyles();
  }

  loadSleeveStyles(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (sleeveStyles) => this.sleeveStyles.set(sleeveStyles),
        error: () => this.loadError.set('Could not load sleeve styles.'),
      });
  }

  openForm(sleeveStyle: SleeveStyle | null = null): void {
    this.actionError.set('');
    this.editing.set(sleeveStyle);
    this.form.reset({
      name: sleeveStyle?.name ?? '',
      isActive: sleeveStyle?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveSleeveStyle(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a sleeve style name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const sleeveStyle = this.editing();
    const request = sleeveStyle
      ? this.service.update(sleeveStyle.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadSleeveStyles();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the sleeve style.');
      },
    });
  }

  deleteSleeveStyle(sleeveStyle: SleeveStyle): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(sleeveStyle.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadSleeveStyles(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the sleeve style.');
        },
      });
  }
}
