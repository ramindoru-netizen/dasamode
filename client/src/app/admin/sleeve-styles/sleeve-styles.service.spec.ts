import { TestBed } from '@angular/core/testing';
import { SleeveStylesService } from './sleeve-styles.service';

describe('SleeveStylesService', () => {
  let service: SleeveStylesService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    service = TestBed.inject(SleeveStylesService);
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });
});
