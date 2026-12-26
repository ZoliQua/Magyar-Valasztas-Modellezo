import { describe, it, expect } from 'vitest';
import { InputError, parseSimulationInput } from '../validateInput';

const valid = { listShares: { tisza: 50, fidesz_kdnp: 40, other: 10 }, baseYear: 2022, turnoutPct: 70 };

describe('szimulációs bemenet ellenőrzése', () => {
  it('érvényes bemenetet elfogad', () => {
    expect(parseSimulationInput(valid)).toMatchObject({ ...valid, swingMode: 'national', oevkOverrides: {} });
  });

  it.each([
    ['nincs törzs', undefined],
    ['tömb', []],
    ['nincs listShares', { ...valid, listShares: undefined }],
    ['ismeretlen párt', { ...valid, listShares: { valami: 50 } }],
    ['__proto__ kulcs', { ...valid, listShares: JSON.parse('{"__proto__": 50}') }],
    ['nem szám', { ...valid, listShares: { tisza: '50' } }],
    ['negatív', { ...valid, listShares: { tisza: -1 } }],
    ['nulla összeg', { ...valid, listShares: { tisza: 0 } }],
    ['részvétel', { ...valid, turnoutPct: 101 }],
    ['ismeretlen OEVK', { ...valid, oevkOverrides: { '99_99': { tisza: 1 } } }],
    ['swingMode', { ...valid, swingMode: 'x' }],
  ])('elutasítja: %s', (_name, body) => {
    expect(() => parseSimulationInput(body)).toThrow(InputError);
  });
});
