import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NecklinesCollars } from './necklines-collars';

describe('NecklinesCollars', () => {
  let component: NecklinesCollars;
  let fixture: ComponentFixture<NecklinesCollars>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NecklinesCollars],
    }).compileComponents();

    fixture = TestBed.createComponent(NecklinesCollars);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
