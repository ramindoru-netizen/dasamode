import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SleeveStyles } from './sleeve-styles';

describe('SleeveStyles', () => {
  let component: SleeveStyles;
  let fixture: ComponentFixture<SleeveStyles>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SleeveStyles],
    }).compileComponents();

    fixture = TestBed.createComponent(SleeveStyles);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
