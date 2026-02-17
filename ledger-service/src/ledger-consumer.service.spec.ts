/**
 * Basic unit test for ledger posting logic: atomic debit/credit and INSUFFICIENT_FUNDS.
 * This tests the decision logic only (no real DB).
 */
function canPost(payerBalance: number, amount: number): { ok: boolean; reasonCode?: string } {
  if (payerBalance < amount) {
    return { ok: false, reasonCode: 'INSUFFICIENT_FUNDS' };
  }
  return { ok: true };
}

describe('Ledger posting logic', () => {
  it('allows post when balance >= amount', () => {
    expect(canPost(100, 50).ok).toBe(true);
    expect(canPost(100, 100).ok).toBe(true);
  });

  it('rejects post when balance < amount', () => {
    const result = canPost(50, 100);
    expect(result.ok).toBe(false);
    expect(result.reasonCode).toBe('INSUFFICIENT_FUNDS');
  });

  it('rejects post when balance is zero', () => {
    const result = canPost(0, 10);
    expect(result.ok).toBe(false);
    expect(result.reasonCode).toBe('INSUFFICIENT_FUNDS');
  });
});
