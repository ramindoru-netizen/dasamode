import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { Colors } from './colors';
import { ColorsService, type Color } from './colors.service';

describe('Colors', () => {
  let component: Colors;
  let fixture: ComponentFixture<Colors>;
  const legacyColor: Color = { id: 7, name: 'Sage Green', hexCode: null, isActive: false };
  const create = vi.fn();
  const update = vi.fn();

  beforeEach(async () => {
    create.mockReset().mockReturnValue(of(legacyColor));
    update.mockReset().mockReturnValue(of(undefined));
    await TestBed.configureTestingModule({
      imports: [Colors],
      providers: [provideRouter([]), {
        provide: ColorsService,
        useValue: { list: () => of([legacyColor]), create, update },
      }],
    }).compileComponents();

    fixture = TestBed.createComponent(Colors);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('accepts a typed code without the hash and saves uppercase #RRGGBB', () => {
    component.openForm();
    component.form.controls.name.setValue(' Sage Green ');
    component.form.controls.hexCode.setValue(' 9aa785 ');

    expect(component.hexPreview).toBe('#9AA785');
    component.saveColor();
    expect(create).toHaveBeenCalledWith('Sage Green', '#9AA785');
  });

  it.each(['', '#123', '#1234567', '#12GG45', 'red', '##9AA785', '#9A A785'])(
    'blocks saving invalid hex input %j', value => {
      component.openForm();
      component.form.patchValue({ name: 'Sage Green', hexCode: value });
      component.saveColor();

      expect(component.form.controls.hexCode.touched).toBe(true);
      expect(component.form.controls.hexCode.invalid).toBe(true);
      expect(component.hexPreview).toBeNull();
      expect(create).not.toHaveBeenCalled();
    },
  );

  it('lets a legacy color get a hex code and preserves its inactive status', () => {
    component.openForm(legacyColor);
    component.form.controls.hexCode.setValue(' #9aa785 ');
    component.normalizeHexInput();

    expect(component.form.controls.hexCode.value).toBe('#9AA785');
    component.saveColor();
    expect(update).toHaveBeenCalledWith(7, { name: 'Sage Green', hexCode: '#9AA785', isActive: false });
  });
});
