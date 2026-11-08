import { randomInt } from 'node:crypto';

const FIRST = [
  'ADIRE',
  'ASO',
  'INDIGO',
  'CLAY',
  'KOLA',
  'PALM',
  'IVORY',
  'CORAL',
  'AMBER',
  'CEDAR',
  'OCHRE',
  'SAGE',
  'LILAC',
  'HONEY',
  'PEARL',
  'EBONY',
  'MANGO',
  'GUAVA',
  'BAOBAB',
  'IROKO',
  'SHEA',
  'COWRIE',
  'DRUM',
  'KORA',
  'LOOM',
  'BEAD',
  'RAFFIA',
  'GELE',
  'AGBADA',
  'ZOBO',
  'OKRA',
  'MOON',
] as const;

const SECOND = [
  'GOLD',
  'SILK',
  'ROSE',
  'STAR',
  'SUN',
  'RIVER',
  'BLOOM',
  'GLOW',
  'DAWN',
  'DUSK',
  'SONG',
  'DANCE',
  'FLAME',
  'STONE',
  'LEAF',
  'WAVE',
  'BELL',
  'RING',
  'HEART',
  'CROWN',
  'LACE',
  'PETAL',
  'SKY',
  'TIDE',
  'JOY',
  'SPARK',
  'GROVE',
  'HILL',
  'BRIDGE',
  'GATE',
  'FEAST',
  'LIGHT',
] as const;

/**
 * Like ADIRE-GOLD-27: easy to read out and type, about 92,000 combinations.
 * Not a secret on its own: personal links bypass it, and unlock attempts are
 * rate-limited (milestone 4).
 */
export function generateAccessCode(): string {
  return [
    FIRST[randomInt(FIRST.length)],
    SECOND[randomInt(SECOND.length)],
    randomInt(10, 100),
  ].join('-');
}
