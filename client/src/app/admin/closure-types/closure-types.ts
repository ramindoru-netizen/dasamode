import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { ClosureTypesService, type ClosureType } from './closure-types.service';

@Component({
  selector: 'app-closure-types',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './closure-types.html',
  styleUrl: './closure-types.css',
})
export class ClosureTypes implements OnInit {
  private readonly service = inject(ClosureTypesService);

  readonly closureTypes = signal<ClosureType[]>([]);
  readonly closureTypeToDelete = signal<ClosureType | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<ClosureType | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadClosureTypes();
  }

  loadClosureTypes(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (closureTypes) => this.closureTypes.set(closureTypes),
        error: () => this.loadError.set('Could not load closure type.'),
      });
  }

  openForm(closureType: ClosureType | null = null): void {
    this.actionError.set('');
    this.editing.set(closureType);
    this.form.reset({
      name: closureType?.name ?? '',
      isActive: closureType?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveClosureType(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a closure type name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const closureType = this.editing();
    const request = closureType
      ? this.service.update(closureType.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadClosureTypes();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the closure type.');
      },
    });
  }

  deleteClosureType(closureType: ClosureType): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(closureType.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadClosureTypes(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the closure type.');
        },
      });
  }
}
