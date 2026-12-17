import { inject } from '@angular/core';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { ProductsService } from './admin/products/products.service';
import { ProductImagesService } from './admin/product-images/product-images.service';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { Login } from './admin/login/login';
import { Panel } from './admin/panel/panel';
import { Users } from './admin/users/users';
import { AddUser } from './admin/users/add-user/add-user';
import { EditUser } from './admin/users/edit-user/edit-user';
import { Departments } from './admin/departments/departments';
import { SleeveStyles } from './admin/sleeve-styles/sleeve-styles';
import { NecklinesCollars } from './admin/necklines-collars/necklines-collars';
import { Seasons } from './admin/seasons/seasons';
import { Patterns } from './admin/patterns/patterns';
import { GarmentStyles } from './admin/garment-styles/garment-styles';
import { Materials } from './admin/materials/materials';
import { ClosureTypes } from './admin/closure-types/closure-types';
import { Occasions } from './admin/occasions/occasions';
import { Colors } from './admin/colors/colors';
import { SizeGroups } from './admin/size-groups/size-groups';
import { SizeOptions } from './admin/size-options/size-options';
import { Sizes } from './admin/sizes/sizes';
import { Products } from './admin/products/products';
import { ProductSections } from './admin/product-sections/product-sections';
import { Categories } from './admin/categories/categories';
import { ProductTypes } from './admin/product-types/product-types';
import { ProductVariants } from './admin/product-variants/product-variants';
import co from '@angular/common/locales/co';
function requireStaffSession(adminOnly = false): CanActivateFn {
  return async () => {
    const router = inject(Router);
    const loginPage = router.parseUrl('/admin/login');

    try {
      const response = await fetch('/api/admin/me', { cache: 'no-store' });

      if (response.status !== 200) {
        return loginPage;
      }

      if (!adminOnly) {
        return true;
      }

      const session = await response.json();
      return session.isAdmin === true ? true : router.parseUrl('/admin');
    } catch {
      return loginPage;
    }
  };
}

const staffGuard = requireStaffSession();
const adminGuard = requireStaffSession(true);

export const routes: Routes = [
  { path: 'admin/login', component: Login },
  { path: 'admin/users/add', component: AddUser, canActivate: [adminGuard] },
  { path: 'admin/users/:id/edit', component: EditUser, canActivate: [adminGuard] },
  { path: 'admin/users', component: Users, canActivate: [adminGuard] },

  {
    path: 'admin/administration',
    component: Panel,
    canActivate: [adminGuard],
    data: { showAdministration: true },
  },
  { path: 'admin', component: Panel, canActivate: [staffGuard] },
  { path: 'admin/departments', component: Departments, canActivate: [adminGuard] },
  { path: 'admin/sleeve-styles', component: SleeveStyles, canActivate: [adminGuard] },
  { path: 'admin/necklines-collars', component: NecklinesCollars, canActivate: [adminGuard] },
  { path: 'admin/seasons', component: Seasons, canActivate: [adminGuard] },
  { path: 'admin/patterns', component: Patterns, canActivate: [adminGuard] },
  { path: 'admin/garment-styles', component: GarmentStyles, canActivate: [adminGuard] },
  { path: 'admin/materials', component: Materials, canActivate: [adminGuard] },
  { path: 'admin/closure-types', component: ClosureTypes, canActivate: [adminGuard] },
  { path: 'admin/occasions', component: Occasions, canActivate: [adminGuard] },
  { path: 'admin/colors', component: Colors, canActivate: [adminGuard] },
  { path: 'admin/sizes', component: Sizes, canActivate: [adminGuard] },
  { path: 'admin/products', component: ProductSections, canActivate: [adminGuard] },
  { path: 'admin/products/manage', component: Products, canActivate: [adminGuard] },
  { path: 'admin/products/variants', component: ProductVariants, canActivate: [adminGuard] },
  {
    path: 'admin/products/images',
    canActivate: [adminGuard],
    providers: [provideHttpClient(withXhr()), ProductsService, ProductImagesService],
    loadComponent: () => import('./admin/product-images/product-images').then(m => m.ProductImages),
  },
  { path: 'admin/products/categories', component: Categories, canActivate: [adminGuard] },
  { path: 'admin/products/types', component: ProductTypes, canActivate: [adminGuard] },
  { path: 'admin/size-groups', component: SizeGroups, canActivate: [adminGuard] },
  { path: 'admin/size-options', component: SizeOptions, canActivate: [adminGuard] },
  {
    path: '',
    loadComponent: () => import('./storefront/storefront').then(m => m.Storefront),
    children: [
      { path: '', pathMatch: 'full', title: 'DasaMode', loadComponent: () => import('./storefront/storefront-home').then(m => m.StorefrontHome) },
      { path: 'products', title: 'Shop | DasaMode', loadComponent: () => import('./storefront/storefront-products').then(m => m.StorefrontProducts) },
      { path: 'products/:slug', title: 'Product | DasaMode', loadComponent: () => import('./storefront/product-detail').then(m => m.ProductDetail) },
    ],
  },
];
