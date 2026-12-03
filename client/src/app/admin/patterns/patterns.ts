import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { PatternsService, type Pattern } from './patterns.service';

@Component({
  selector: 'app-patterns',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './patterns.html',
  styleUrl: './patterns.css',
})
export class Patterns implements OnInit {
  private readonly service = inject(PatternsService);

  readonly patterns = signal<Pattern[]>([]);
  readonly patternToDelete = signal<Pattern | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<Pattern | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadPatterns();
  }

  loadPatterns(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (patterns) => this.patterns.set(patterns),
        error: () => this.loadError.set('Could not load patterns.'),
      });
  }

  openForm(pattern: Pattern | null = null): void {
    this.actionError.set('');
    this.editing.set(pattern);
    this.form.reset({
      name: pattern?.name ?? '',
      isActive: pattern?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  savePattern(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a pattern name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const pattern = this.editing();
    const request = pattern
      ? this.service.update(pattern.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadPatterns();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the pattern.');
      },
    });
  }

  deletePattern(pattern: Pattern): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(pattern.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadPatterns(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the pattern.');
        },
      });
  }
}
