import { ComponentFixture, TestBed } from '@angular/core/testing';
import { GarmentStyles } from './garment-styles';

describe('GarmentStyles', () => {
  let component: GarmentStyles;
  let fixture: ComponentFixture<GarmentStyles>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [GarmentStyles],
    }).compileComponents();

    fixture = TestBed.createComponent(GarmentStyles);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
