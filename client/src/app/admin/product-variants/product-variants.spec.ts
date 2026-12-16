import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { ProductVariants } from './product-variants';
import { ProductVariantsService, type ProductVariant } from './product-variants.service';

describe('ProductVariants', () => {
  const small: ProductVariant = {
    id: 2, productId: 1, productName: 'Sage Tie-Neck Blouse', colorId: 10,
    colorName: 'Sage Green', sizeOptionId: 20, sizeOptionName: 'S', sku: 'OLD-SMALL-SKU',
    price: 69, stockQuantity: 8, isActive: true,
  };
  const medium: ProductVariant = {
    ...small, id: 3, sizeOptionId: 21, sizeOptionName: 'M', sku: 'OLD-MEDIUM-SKU',
    price: 72, stockQuantity: 0,
  };
  const blue: ProductVariant = {
    ...small, id: 4, colorId: 11, colorName: 'Blue', sku: 'OTHER-COLOR-SKU',
    price: 80, stockQuantity: 20,
  };
  const jeans = { id: 3, name: 'Washed Black Wide-Leg Jeans', styleCode: 'DM-JN-102', sizeGroupId: 2 };

  let fixture: ComponentFixture<ProductVariants>;
  let page: HTMLElement;
  const create = vi.fn();
  const update = vi.fn();

  beforeEach(async () => {
    create.mockReset().mockReturnValue(of(small));
    update.mockReset().mockReturnValue(of(undefined));
    await TestBed.configureTestingModule({
      imports: [ProductVariants],
      providers: [provideRouter([]), {
        provide: ProductVariantsService,
        useValue: {
          list: () => of([medium, blue, small]),
          lookups: () => of({
            products: [
              { id: 1, name: small.productName, styleCode: 'DM-BL-101', sizeGroupId: 1 },
              { id: 2, name: 'Legacy product', sizeGroupId: null },
              jeans,
            ],
            colors: [{ id: 10, name: 'Sage Green' }, { id: 11, name: 'Blue' }],
            sizeOptions: [
              ...['S', 'M', 'L'].map((name, index) => ({ id: 20 + index, name, sizeGroupId: 1, sizeGroupName: 'Letters' })),
              ...['28', '30', '32', '34'].map((name, index) => ({ id: 30 + index, name, sizeGroupId: 2, sizeGroupName: 'Waist Sizes' })),
            ],
          }),
          create,
          update,
        },
      }],
    }).compileComponents();

    fixture = TestBed.createComponent(ProductVariants);
    page = fixture.nativeElement;
    fixture.detectChanges();
  });

  function button(text: string): HTMLButtonElement {
    return Array.from(page.querySelectorAll('button')).find(item => item.textContent?.trim() === text)!;
  }

  function choose(control: string, label: string): void {
    const select = page.querySelector<HTMLSelectElement>(`select[formControlName="${control}"]`)!;
    const option = Array.from(select.options).find(item => item.textContent?.trim() === label)!;
    expect(option.disabled).toBe(false);
    select.value = option.value;
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  }

  function input(control: string): HTMLInputElement {
    return page.querySelector<HTMLInputElement>(`input[formControlName="${control}"]`)!;
  }

  function enter(control: string, value: string): void {
    const field = input(control);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function sizeLabels(): string[] {
    return Array.from(page.querySelectorAll('select[formControlName="sizeOptionId"] option'), option => option.textContent!.trim());
  }

  function openBlouse(): void {
    button('+ Add Variant').click();
    fixture.detectChanges();
    choose('productId', small.productName);
    choose('colorId', small.colorName);
  }

  it('prefills from the newest variant for the same color and saves edited amounts for the new size', () => {
    openBlouse();
    choose('sizeOptionId', 'Letters — L');

    expect(input('stockQuantity').value).toBe('0');
    expect(input('price').value).toBe('72');
    expect(input('sku').value).toBe('DM-BL-101-SAGE-GREEN-L');
    expect(input('sku').readOnly).toBe(true);

    enter('stockQuantity', '6');
    enter('price', '75');
    button('Save variant').click();

    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      productId: 1, colorId: 10, sizeOptionId: 22, stockQuantity: 6, price: 75,
      sku: 'DM-BL-101-SAGE-GREEN-L',
    }));
  });

  it('shows the saved variant, blocks a duplicate add, and updates the existing row with its saved SKU', () => {
    openBlouse();
    choose('sizeOptionId', 'Letters — S (already added)');

    expect(button('Save variant').disabled).toBe(true);
    expect(input('stockQuantity').value).toBe('8');
    expect(input('price').value).toBe('69');
    expect(input('sku').value).toBe(small.sku);

    button('Edit existing variant').click();
    fixture.detectChanges();
    expect(input('sku').readOnly).toBe(true);
    expect(input('price').readOnly).toBe(false);
    enter('stockQuantity', '11');
    button('Save variant').click();

    expect(create).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(small.id, expect.objectContaining({ stockQuantity: 11, sku: small.sku }));
  });

  it('accepts an explicit SKU override for a new variant', () => {
    openBlouse();
    choose('sizeOptionId', 'Letters — L');
    button('Edit SKU').click();
    fixture.detectChanges();
    expect(input('sku').readOnly).toBe(false);

    enter('sku', ' SUPPLIER-100-L ');
    button('Save variant').click();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ sku: 'SUPPLIER-100-L' }));
  });

  it('defaults a legacy product with no matching variants to zero and uses its ID in the SKU', () => {
    openBlouse();
    choose('sizeOptionId', 'Letters — L');
    choose('productId', 'Legacy product');

    expect(input('stockQuantity').value).toBe('0');
    expect(input('price').value).toBe('0');
    expect(sizeLabels()).toEqual(['No size']);
    expect(input('sku').value).toBe('PRODUCT-2-SAGE-GREEN');
  });

  it('shows the selected product’s size group and clears an incompatible size when switching products', () => {
    openBlouse();
    expect(sizeLabels()).toEqual(['No size', 'Letters — S (already added)', 'Letters — M (already added)', 'Letters — L']);
    choose('sizeOptionId', 'Letters — L');
    choose('productId', jeans.name);

    expect(sizeLabels()).toEqual(['No size', 'Waist Sizes — 28', 'Waist Sizes — 30', 'Waist Sizes — 32', 'Waist Sizes — 34']);
    expect(fixture.componentInstance.form.controls.sizeOptionId.value).toBeNull();
    choose('sizeOptionId', 'Waist Sizes — 30');
    expect(input('sku').value).toBe('DM-JN-102-SAGE-GREEN-30');
  });

  it('blocks a mismatched size from a new variant', () => {
    openBlouse();
    fixture.componentInstance.form.controls.sizeOptionId.setValue(31);
    fixture.componentInstance.saveVariant();

    expect(create).not.toHaveBeenCalled();
    expect(fixture.componentInstance.actionError()).toContain('size group');
  });

  it('keeps an existing unavailable size visible and allows a quantity-only edit', () => {
    fixture.componentInstance.openForm({ ...small, productId: jeans.id, productName: jeans.name });
    fixture.detectChanges();
    expect(sizeLabels()).toContain('S (unavailable)');
    expect(sizeLabels()).not.toContain('Letters — M');
    enter('stockQuantity', '14');
    button('Save variant').click();

    expect(update).toHaveBeenCalledWith(small.id, expect.objectContaining({ sizeOptionId: small.sizeOptionId, stockQuantity: 14 }));
  });
});
