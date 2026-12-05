import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, map } from 'rxjs';
import { SizeGroupsService, type SizeGroup } from './size-groups.service';

@Component({ selector: 'app-size-groups', standalone: true, imports: [ReactiveFormsModule, RouterLink], templateUrl: './size-groups.html', styleUrl: './size-groups.css' })
export class SizeGroups implements OnInit {
  private readonly service = inject(SizeGroupsService);
  readonly sizeGroups = signal<SizeGroup[]>([]); readonly sizeGroupToDelete = signal<SizeGroup | null>(null);
  readonly loading = signal(true); readonly loadError = signal(''); readonly actionError = signal(''); readonly saving = signal(false);
  readonly editing = signal<SizeGroup | null>(null); readonly formOpen = signal(false);
  readonly form = new FormGroup({ name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }), isActive: new FormControl(true, { nonNullable: true }) });
  ngOnInit(): void { this.loadSizeGroups(); }
  loadSizeGroups(): void { this.loading.set(true); this.loadError.set(''); this.service.list().pipe(finalize(() => this.loading.set(false))).subscribe({ next: items => this.sizeGroups.set(items), error: () => this.loadError.set('Could not load size groups.') }); }
  openForm(item: SizeGroup | null = null): void { this.actionError.set(''); this.editing.set(item); this.form.reset({ name: item?.name ?? '', isActive: item?.isActive ?? true }); this.formOpen.set(true); }
  closeForm(): void { this.formOpen.set(false); this.actionError.set(''); }
  saveSizeGroup(): void {
    if (this.saving()) return;
    const { name, isActive } = this.form.getRawValue(); const trimmedName = name.trim();
    if (this.form.invalid || !trimmedName) { this.actionError.set('Enter a size group name of 1 to 100 characters.'); return; }
    this.actionError.set(''); this.saving.set(true); const item = this.editing();
    const request = item ? this.service.update(item.id, { name: trimmedName, isActive }) : this.service.create(trimmedName).pipe(map(() => undefined));
    request.pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => { this.closeForm(); this.loadSizeGroups(); }, error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not save the size group.') });
  }
  deleteSizeGroup(item: SizeGroup): void { if (this.saving()) return; this.actionError.set(''); this.saving.set(true); this.service.delete(item.id).pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => this.loadSizeGroups(), error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not delete the size group.') }); }
}
