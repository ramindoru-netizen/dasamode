import { TestBed } from '@angular/core/testing';
import { ClosureTypesService } from './closure-types.service';

describe('ClosureTypesService', () => {
  let service: ClosureTypesService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(ClosureTypesService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
