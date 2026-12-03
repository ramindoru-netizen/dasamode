import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { MaterialsService, type Material } from './materials.service';

@Component({
  selector: 'app-materials',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './materials.html',
  styleUrl: './materials.css',
})
export class Materials implements OnInit {
  private readonly service = inject(MaterialsService);

  readonly materials = signal<Material[]>([]);
  readonly materialToDelete = signal<Material | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<Material | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadMaterials();
  }

  loadMaterials(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (materials) => this.materials.set(materials),
        error: () => this.loadError.set('Could not load materials.'),
      });
  }

  openForm(material: Material | null = null): void {
    this.actionError.set('');
    this.editing.set(material);
    this.form.reset({
      name: material?.name ?? '',
      isActive: material?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveMaterial(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a material name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const material = this.editing();
    const request = material
      ? this.service.update(material.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadMaterials();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the material.');
      },
    });
  }

  deleteMaterial(material: Material): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(material.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadMaterials(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the material.');
        },
      });
  }
}
