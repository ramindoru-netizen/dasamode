import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ClosureTypes } from './closure-types';

describe('ClosureTypes', () => {
  let component: ClosureTypes;
  let fixture: ComponentFixture<ClosureTypes>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ClosureTypes],
    }).compileComponents();

    fixture = TestBed.createComponent(ClosureTypes);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
