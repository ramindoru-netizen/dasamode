import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { DepartmentsService, type Department } from './departments.service';


@Component({
  selector: 'app-departments',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './departments.html',
  styleUrl: './departments.css',
})
export class Departments implements OnInit {
  private readonly service = inject(DepartmentsService);

  readonly departments = signal<Department[]>([]);
  readonly departmentToDelete = signal<Department | null>(null);
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly saving = signal(false);
  readonly editing = signal<Department | null>(null);
  readonly formOpen = signal(false);

  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(100)],
    }),
    isActive: new FormControl(true, { nonNullable: true }),
  });

  ngOnInit(): void {
    this.loadDepartments();
  }

  loadDepartments(): void {
    this.loading.set(true);
    this.loadError.set('');

    this.service.list()
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: (departments) => this.departments.set(departments),
        error: () => this.loadError.set('Could not load departments.'),
      });
  }

  openForm(department: Department | null = null): void {
    this.actionError.set('');
    this.editing.set(department);
    this.form.reset({
      name: department?.name ?? '',
      isActive: department?.isActive ?? true,
    });
    this.formOpen.set(true);
  }

  closeForm(): void {
    this.formOpen.set(false);
    this.actionError.set('');
  }

  saveDepartment(): void {
    if (this.saving()) {
      return;
    }

    const { name, isActive } = this.form.getRawValue();
    const trimmedName = name.trim();

    if (this.form.invalid || !trimmedName) {
      this.actionError.set('Enter a department name of 1 to 100 characters.');
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    const department = this.editing();
    const request = department
      ? this.service.update(department.id, { name: trimmedName, isActive })
      : this.service.create(trimmedName).pipe(map((): void => undefined));

    request.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.closeForm();
        this.loadDepartments();
      },
      error: (error: HttpErrorResponse) => {
        this.actionError.set(error.error?.message || 'Could not save the department.');
      },
    });
  }

  deleteDepartment(department: Department): void {
    if (this.saving()) {
      return;
    }

    this.actionError.set('');
    this.saving.set(true);

    this.service.delete(department.id)
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: () => this.loadDepartments(),
        error: (error: HttpErrorResponse) => {
          this.actionError.set(error.error?.message || 'Could not delete the department.');
        },
      });
  }
}
