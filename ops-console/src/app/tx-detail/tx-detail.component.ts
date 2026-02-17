import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService, Transaction, TxEvent } from '../api.service';

@Component({
  selector: 'app-tx-detail',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <a routerLink="/tx" class="btn btn-secondary" style="margin-bottom:1rem">← Back to list</a>
    @if (tx) {
      <h1>Transaction {{ tx.id.slice(0, 8) }}…</h1>
      <table>
        <tr><th>Type</th><td>{{ tx.type }}</td></tr>
        <tr><th>Payer</th><td>{{ tx.payer_id }}</td></tr>
        <tr><th>Payee</th><td>{{ tx.payee_id }}</td></tr>
        <tr><th>Amount</th><td>{{ tx.amount }}</td></tr>
        <tr><th>Channel</th><td>{{ tx.channel }}</td></tr>
        <tr><th>Status</th><td><span class="badge badge-{{ tx.status }}">{{ tx.status }}</span></td></tr>
        @if (tx.reason_code) {
          <tr><th>Reason</th><td>{{ tx.reason_code }}: {{ tx.reason_text }}</td></tr>
        }
        <tr><th>Requested</th><td>{{ tx.requested_at }}</td></tr>
        <tr><th>Updated</th><td>{{ tx.updated_at }}</td></tr>
      </table>
      @if (tx.status === 'FAILED') {
        <button class="btn btn-primary" (click)="retry()" [disabled]="retrying">Retry</button>
        @if (retryMessage) { <span style="margin-left:0.5rem">{{ retryMessage }}</span> }
      }
      <h2 style="margin-top:1.5rem">Event timeline</h2>
      <ul class="timeline">
        @for (ev of events; track ev.id) {
          <li>
            <span class="event-type">{{ ev.event_type }}</span>
            <span class="event-time">{{ ev.created_at }}</span>
          </li>
        } @empty {
          <li>No events yet</li>
        }
      </ul>
    } @else if (loading) {
      <p>Loading…</p>
    } @else {
      <p>Transaction not found</p>
    }
  `,
})
export class TxDetailComponent implements OnInit {
  tx: Transaction | null = null;
  events: TxEvent[] = [];
  loading = true;
  retrying = false;
  retryMessage = '';

  constructor(
    private route: ActivatedRoute,
    private api: ApiService,
  ) {}

  ngOnInit() {
    const id = this.route.snapshot.paramMap.get('id');
    if (!id) return;
    this.api.getById(id).subscribe({
      next: (t) => {
        this.tx = t;
        this.loading = false;
        this.api.getEvents(id).subscribe((e) => (this.events = e));
      },
      error: () => (this.loading = false),
    });
  }

  retry() {
    if (!this.tx) return;
    this.retrying = true;
    this.retryMessage = '';
    this.api.retry(this.tx.id).subscribe({
      next: (res) => {
        this.retrying = false;
        this.retryMessage = res.ok ? 'Retry initiated' : (res.message || 'Error');
        if (res.ok) this.ngOnInit();
      },
      error: () => {
        this.retrying = false;
        this.retryMessage = 'Request failed';
      },
    });
  }
}
