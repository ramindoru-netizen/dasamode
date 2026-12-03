import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { NecklinesCollarsService, type NecklinesCollar } from './necklines-collars.service';

@Component({
  selector: 'app-necklines-collars',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './necklines-collars.html',
  styleUrl: './necklines-collars.css',
})
export class NecklinesCollars implements OnInit {
  private readonly service = inject(NecklinesCollarsService);

  readonly necklinesCollars = signal<NecklinesCollar[]>([]);
  readonly necklinesCollarToDelete = signal<NecklinesCollar | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<NecklinesCollar | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadNecklinesCollars();
  }

  loadNecklinesCollars(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (necklinesCollars) => this.necklinesCollars.set(necklinesCollars),
        error: () => this.loadError.set('Could not load necklines or collars.'),
      });
  }

  openForm(necklinesCollar: NecklinesCollar | null = null): void {
    this.actionError.set('');
    this.editing.set(necklinesCollar);
    this.form.reset({
      name: necklinesCollar?.name ?? '',
      isActive: necklinesCollar?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveNecklinesCollars(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a necklines or collar name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const necklinesCollar = this.editing();
    const request = necklinesCollar
      ? this.service.update(necklinesCollar.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadNecklinesCollars();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the necklines or collar.');
      },
    });
  }

  deleteNecklinesCollars(necklinesCollar: NecklinesCollar): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(necklinesCollar.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadNecklinesCollars(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the necklines or collar.');
        },
      });
  }
}
