import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { ApiService, Transaction, TxListResponse } from '../api.service';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-tx-list',
  standalone: true,
  imports: [CommonModule, RouterLink, FormsModule],
  template: `
    <h1>Transaction List</h1>
    <div class="filters">
      <div class="form-group">
        <label>Status</label>
        <select [(ngModel)]="status" (ngModelChange)="load()">
          <option value="">All</option>
          <option value="RECEIVED">RECEIVED</option>
          <option value="VALIDATED">VALIDATED</option>
          <option value="COMPLETED">COMPLETED</option>
          <option value="REJECTED">REJECTED</option>
          <option value="FAILED">FAILED</option>
        </select>
      </div>
      <div class="form-group">
        <label>From (date)</label>
        <input type="date" [(ngModel)]="from" (ngModelChange)="load()" />
      </div>
      <div class="form-group">
        <label>To (date)</label>
        <input type="date" [(ngModel)]="to" (ngModelChange)="load()" />
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>ID</th>
          <th>Type</th>
          <th>Payer</th>
          <th>Payee</th>
          <th>Amount</th>
          <th>Channel</th>
          <th>Status</th>
          <th>Requested</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        @for (tx of list; track tx.id) {
          <tr>
            <td>{{ tx.id.slice(0, 8) }}…</td>
            <td>{{ tx.type }}</td>
            <td>{{ tx.payer_id }}</td>
            <td>{{ tx.payee_id }}</td>
            <td>{{ tx.amount }}</td>
            <td>{{ tx.channel }}</td>
            <td><span class="badge badge-{{ tx.status }}">{{ tx.status }}</span></td>
            <td>{{ tx.requested_at | date:'short' }}</td>
            <td><a [routerLink]="['/tx', tx.id]">Detail</a></td>
          </tr>
        } @empty {
          <tr><td colspan="9">No transactions</td></tr>
        }
      </tbody>
    </table>
    <div class="pagination">
      <button class="btn btn-secondary" [disabled]="page <= 1" (click)="prevPage()">Prev</button>
      <span>Page {{ page }} of {{ totalPages }} ({{ total }} total)</span>
      <button class="btn btn-secondary" [disabled]="page >= totalPages" (click)="nextPage()">Next</button>
    </div>
  `,
  styles: [`
    .filters { display: flex; gap: 1rem; flex-wrap: wrap; margin-bottom: 1rem; }
    .pagination { margin-top: 1rem; display: flex; align-items: center; gap: 1rem; }
  `],
})
export class TxListComponent implements OnInit {
  list: Transaction[] = [];
  total = 0;
  page = 1;
  limit = 20;
  totalPages = 0;
  status = '';
  from = '';
  to = '';

  constructor(private api: ApiService) {}

  ngOnInit() {
    this.load();
  }

  load() {
    this.api.list({
      status: this.status || undefined,
      from: this.from || undefined,
      to: this.to || undefined,
      page: this.page,
      limit: this.limit,
    }).subscribe((res: TxListResponse) => {
      this.list = res.data;
      this.total = res.total;
      this.totalPages = Math.max(1, Math.ceil(res.total / res.limit));
    });
  }

  prevPage() {
    if (this.page > 1) {
      this.page--;
      this.load();
    }
  }

  nextPage() {
    if (this.page < this.totalPages) {
      this.page++;
      this.load();
    }
  }
}
