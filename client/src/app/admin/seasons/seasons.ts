import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { SeasonsService, type Season } from './seasons.service';

@Component({
  selector: 'app-seasons',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './seasons.html',
  styleUrl: './seasons.css',
})
export class Seasons implements OnInit {
  private readonly service = inject(SeasonsService);

  readonly seasons = signal<Season[]>([]);
  readonly seasonToDelete = signal<Season | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<Season | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadSeasons();
  }

  loadSeasons(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (seasons) => this.seasons.set(seasons),
        error: () => this.loadError.set('Could not load seasons.'),
      });
  }

  openForm(season: Season | null = null): void {
    this.actionError.set('');
    this.editing.set(season);
    this.form.reset({
      name: season?.name ?? '',
      isActive: season?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveSeason(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a season name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const season = this.editing();
    const request = season
      ? this.service.update(season.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadSeasons();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the season.');
      },
    });
  }

  deleteSeason(season: Season): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(season.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadSeasons(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the season.');
        },
      });
  }
}
