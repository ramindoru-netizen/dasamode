import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { OccasionsService, type Occasion } from './occasions.service';

@Component({
  selector: 'app-occasions',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './occasions.html',
  styleUrl: './occasions.css',
})
export class Occasions implements OnInit {
  private readonly service = inject(OccasionsService);

  readonly occasions = signal<Occasion[]>([]);
  readonly occasionToDelete = signal<Occasion | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<Occasion | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadOccasions();
  }

  loadOccasions(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (occasions) => this.occasions.set(occasions),
        error: () => this.loadError.set('Could not load occasions.'),
      });
  }

  openForm(occasion: Occasion | null = null): void {
    this.actionError.set('');
    this.editing.set(occasion);
    this.form.reset({
      name: occasion?.name ?? '',
      isActive: occasion?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveOccasion(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a occasion name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const occasion = this.editing();
    const request = occasion
      ? this.service.update(occasion.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadOccasions();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the occasion.');
      },
    });
  }

  deleteOccasion(occasion: Occasion): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(occasion.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadOccasions(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the occasion.');
        },
      });
  }
}
