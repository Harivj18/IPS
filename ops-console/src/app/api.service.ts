import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../environments/environment';

export interface Transaction {
  id: string;
  type: string;
  payer_id: string;
  payee_id: string;
  amount: number;
  channel: string;
  status: string;
  reason_code?: string;
  reason_text?: string;
  requested_at: string;
  updated_at: string;
}

export interface TxEvent {
  id: number;
  txn_id: string;
  event_type: string;
  payload_json: Record<string, unknown>;
  created_at: string;
}

export interface TxListResponse {
  data: Transaction[];
  total: number;
  page: number;
  limit: number;
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private base = environment.apiUrl;

  constructor(private http: HttpClient) {}

  list(params: { status?: string; from?: string; to?: string; page?: number; limit?: number }): Observable<TxListResponse> {
    let httpParams = new HttpParams();
    if (params.status) httpParams = httpParams.set('status', params.status);
    if (params.from) httpParams = httpParams.set('from', params.from);
    if (params.to) httpParams = httpParams.set('to', params.to);
    if (params.page != null) httpParams = httpParams.set('page', params.page.toString());
    if (params.limit != null) httpParams = httpParams.set('limit', params.limit.toString());
    return this.http.get<TxListResponse>(`${this.base}/api/tx`, { params: httpParams });
  }

  getById(id: string): Observable<Transaction> {
    return this.http.get<Transaction>(`${this.base}/api/tx/${id}`);
  }

  getEvents(id: string): Observable<TxEvent[]> {
    return this.http.get<TxEvent[]>(`${this.base}/api/tx/${id}/events`);
  }

  retry(id: string): Observable<{ ok: boolean; message?: string }> {
    return this.http.post<{ ok: boolean; message?: string }>(`${this.base}/api/tx/${id}/retry`, {});
  }
}
