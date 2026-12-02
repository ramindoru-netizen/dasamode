import { inject } from '@angular/core';
import { Router, type CanActivateFn, type Routes } from '@angular/router';
import { Login } from './admin/login/login';
import { Panel } from './admin/panel/panel';
import { Users } from './admin/users/users';
import { AddUser } from './admin/users/add-user/add-user';
import { EditUser } from './admin/users/edit-user/edit-user';
import { Departments } from './admin/departments/departments';
import { SleeveStyles } from './admin/sleeve-styles/sleeve-styles';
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
  { path: 'admin/SleeveStyles', component: SleeveStyles, canActivate: [adminGuard] },
  
];
