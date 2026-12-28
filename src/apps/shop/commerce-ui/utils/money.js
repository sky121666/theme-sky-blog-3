export function toCents(value) {
  if (value == null || value === '') return 0;
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round((num + Number.EPSILON) * 100);
}

export function fromCents(cents) {
  return Math.round(Number(cents) || 0) / 100;
}

export function multiplyCents(unitPrice, quantity = 1) {
  return Math.round(toCents(unitPrice) * (Number(quantity) || 0));
}

export function multiplyMoney(unitPrice, quantity = 1) {
  return fromCents(multiplyCents(unitPrice, quantity));
}

export function sumMoney(amounts) {
  let totalCents = 0;
  for (const amount of amounts) {
    totalCents += toCents(amount);
  }
  return fromCents(totalCents);
}
