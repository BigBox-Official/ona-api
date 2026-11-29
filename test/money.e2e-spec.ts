import {
  currencyExponent,
  toMajorString,
  toMinor,
} from '../src/ona-domain/money';

describe('money (minor units and major strings)', () => {
  it('knows each currency’s decimals', () => {
    expect(currencyExponent('NGN')).toBe(2);
    expect(currencyExponent('jpy')).toBe(0);
    expect(currencyExponent('KWD')).toBe(3);
  });

  it('writes minor units as a major string', () => {
    expect(toMajorString(1050, 'NGN')).toBe('10.50');
    expect(toMajorString(5, 'USD')).toBe('0.05');
    expect(toMajorString(0, 'USD')).toBe('0.00');
    expect(toMajorString(600000, 'NGN')).toBe('6000.00');
    expect(toMajorString(1000, 'JPY')).toBe('1000');
    expect(toMajorString(1234, 'KWD')).toBe('1.234');
    expect(toMajorString(7, 'KWD')).toBe('0.007');
  });

  it('refuses amounts that aren’t whole non-negative minor units', () => {
    expect(() => toMajorString(1.5, 'NGN')).toThrow(RangeError);
    expect(() => toMajorString(-1, 'NGN')).toThrow(RangeError);
  });

  it('reads a major amount back to the same minor units, with no float drift', () => {
    expect(toMinor('10.50', 'NGN')).toBe(1050);
    expect(toMinor(10.5, 'NGN')).toBe(1050);
    expect(toMinor(10, 'NGN')).toBe(1000);
    expect(toMinor('0.10', 'USD')).toBe(10);
    // 19.99 * 100 is 1998.9999999999998 in floating point.
    expect(toMinor(19.99, 'USD')).toBe(1999);
    expect(toMinor('1000', 'JPY')).toBe(1000);
    expect(toMinor('1.234', 'KWD')).toBe(1234);
    expect(toMinor('10.500', 'NGN')).toBe(1050);
  });

  it('round-trips every amount in a range', () => {
    for (let minor = 0; minor < 20000; minor += 7) {
      expect(toMinor(toMajorString(minor, 'USD'), 'USD')).toBe(minor);
      expect(toMinor(Number(toMajorString(minor, 'USD')), 'USD')).toBe(minor);
    }
  });

  it('answers null rather than rounding or guessing', () => {
    expect(toMinor('10.505', 'NGN')).toBeNull();
    expect(toMinor('10.5', 'JPY')).toBeNull();
    expect(toMinor('-1', 'NGN')).toBeNull();
    expect(toMinor('1e3', 'NGN')).toBeNull();
    expect(toMinor(1e21, 'NGN')).toBeNull();
    expect(toMinor('abc', 'NGN')).toBeNull();
    expect(toMinor('', 'NGN')).toBeNull();
    expect(toMinor(Number.NaN, 'NGN')).toBeNull();
    expect(toMinor('99999999999999999999', 'NGN')).toBeNull();
  });
});
