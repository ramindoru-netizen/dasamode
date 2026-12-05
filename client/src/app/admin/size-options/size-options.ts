import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal, type OnInit } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { finalize, forkJoin, map } from 'rxjs';
import { SizeGroupsService, type SizeGroup } from '../size-groups/size-groups.service';
import { SizeOptionsService, type SizeOption } from './size-options.service';

@Component({ selector: 'app-size-options', standalone: true, imports: [ReactiveFormsModule, RouterLink], templateUrl: './size-options.html', styleUrl: './size-options.css' })
export class SizeOptions implements OnInit {
  private readonly service = inject(SizeOptionsService); private readonly groupsService = inject(SizeGroupsService);
  readonly sizeOptions = signal<SizeOption[]>([]); readonly sizeGroups = signal<SizeGroup[]>([]); readonly optionToDelete = signal<SizeOption | null>(null);
  readonly loading = signal(true); readonly loadError = signal(''); readonly actionError = signal(''); readonly saving = signal(false); readonly editing = signal<SizeOption | null>(null); readonly formOpen = signal(false);
  readonly form = new FormGroup({ sizeGroupId: new FormControl(0, { nonNullable: true, validators: [Validators.required, Validators.min(1)] }), label: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.maxLength(100)] }), sortOrder: new FormControl(0, { nonNullable: true, validators: [Validators.min(0)] }), isActive: new FormControl(true, { nonNullable: true }) });
  ngOnInit(): void { this.load(); }
  load(): void { this.loading.set(true); this.loadError.set(''); forkJoin({ groups: this.groupsService.list(), options: this.service.list() }).pipe(finalize(() => this.loading.set(false))).subscribe({ next: result => { this.sizeGroups.set(result.groups); this.sizeOptions.set(result.options); }, error: () => { this.sizeGroups.set([]); this.sizeOptions.set([]); this.loadError.set('Could not load size groups or size options. Please try again.'); } }); }
  openForm(item: SizeOption | null = null): void { this.actionError.set(''); this.editing.set(item); this.form.reset({ sizeGroupId: item?.sizeGroupId ?? this.sizeGroups()[0]?.id ?? 0, label: item?.label ?? '', sortOrder: item?.sortOrder ?? 0, isActive: item?.isActive ?? true }); this.formOpen.set(true); }
  closeForm(): void { this.formOpen.set(false); this.actionError.set(''); }
  saveSizeOption(): void { if (this.saving()) return; const value = this.form.getRawValue(); const label = value.label.trim(); if (this.form.invalid || !label) { this.actionError.set('Select a group and enter a label of 1 to 100 characters.'); return; } this.saving.set(true); const item = this.editing(); const request = item ? this.service.update(item.id, { ...value, label }) : this.service.create({ sizeGroupId: value.sizeGroupId, label, sortOrder: value.sortOrder }).pipe(map(() => undefined)); request.pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => { this.closeForm(); this.load(); }, error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not save the size option.') }); }
  deleteSizeOption(item: SizeOption): void { if (this.saving()) return; this.saving.set(true); this.service.delete(item.id).pipe(finalize(() => this.saving.set(false))).subscribe({ next: () => this.load(), error: (error: HttpErrorResponse) => this.actionError.set(error.error?.message || 'Could not delete the size option.') }); }
}
