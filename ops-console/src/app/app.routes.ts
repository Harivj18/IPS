import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', redirectTo: 'tx', pathMatch: 'full' },
  { path: 'tx', loadComponent: () => import('./tx-list/tx-list.component').then(m => m.TxListComponent) },
  { path: 'tx/:id', loadComponent: () => import('./tx-detail/tx-detail.component').then(m => m.TxDetailComponent) },
];
