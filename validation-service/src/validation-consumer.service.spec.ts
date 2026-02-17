/**
 * Basic unit tests for validation logic (amount, self-transfer, type).
 * Run with: npx jest validation-consumer.service.spec.ts
 */
const ALLOWED_TYPES = ['P2P', 'P2M'];
const MAX_AMOUNT = 5000;

function validate(payload: { type: string; payerId: string; payeeId: string; amount: number }) {
  const { type, payerId, payeeId, amount } = payload;
  if (!ALLOWED_TYPES.includes(type)) {
    return { valid: false, reasonCode: 'INVALID_TYPE', reasonText: 'Invalid transaction type' };
  }
  if (amount <= 0 || amount > MAX_AMOUNT) {
    return { valid: false, reasonCode: 'AMOUNT_INVALID', reasonText: 'Amount must be positive and within limit' };
  }
  if (payerId === payeeId) {
    return { valid: false, reasonCode: 'SELF_TRANSFER', reasonText: 'Payer and payee cannot be the same' };
  }
  return { valid: true };
}

describe('Validation logic', () => {
  it('accepts valid P2P transaction', () => {
    const result = validate({ type: 'P2P', payerId: 'u1', payeeId: 'u2', amount: 100 });
    expect(result.valid).toBe(true);
  });

  it('rejects self-transfer', () => {
    const result = validate({ type: 'P2P', payerId: 'u1', payeeId: 'u1', amount: 50 });
    expect(result.valid).toBe(false);
    expect(result.reasonCode).toBe('SELF_TRANSFER');
  });

  it('rejects amount over limit', () => {
    const result = validate({ type: 'P2P', payerId: 'u1', payeeId: 'u2', amount: 6000 });
    expect(result.valid).toBe(false);
    expect(result.reasonCode).toBe('AMOUNT_INVALID');
  });

  it('rejects zero amount', () => {
    const result = validate({ type: 'P2P', payerId: 'u1', payeeId: 'u2', amount: 0 });
    expect(result.valid).toBe(false);
    expect(result.reasonCode).toBe('AMOUNT_INVALID');
  });

  it('rejects invalid type', () => {
    const result = validate({ type: 'P2B', payerId: 'u1', payeeId: 'u2', amount: 100 });
    expect(result.valid).toBe(false);
    expect(result.reasonCode).toBe('INVALID_TYPE');
  });

  it('accepts P2M at max limit', () => {
    const result = validate({ type: 'P2M', payerId: 'u1', payeeId: 'm1', amount: 5000 });
    expect(result.valid).toBe(true);
  });
});
