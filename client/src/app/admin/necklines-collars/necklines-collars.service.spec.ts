import { TestBed } from '@angular/core/testing';
import { NecklinesCollarsService } from './necklines-collars.service';

describe('NecklinesCollarsService', () => {
  let service: NecklinesCollarsService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(NecklinesCollarsService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
