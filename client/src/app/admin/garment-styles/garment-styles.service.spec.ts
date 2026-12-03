import { TestBed } from '@angular/core/testing';
import { GarmentStylesService } from './garment-styles.service';

describe('GarmentStylesService', () => {
  let service: GarmentStylesService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(GarmentStylesService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
