import { heirloomPage } from '../src/domains/public/keepsakes/template/heirloom-page';
import type { KeepsakeContent } from '../src/domains/public/keepsakes/utils/keepsake-content';

const content = (
  notes: KeepsakeContent['notes'],
  size: KeepsakeContent['size'] = 'a4',
) =>
  ({
    design: 'heirloom',
    coverPhoto: null,
    nameA: 'Tolu',
    nameB: 'Marco',
    look: {
      theme: 'woven',
      palette: 'clay',
      nameStyle: 'great_vibes',
      emblem: 'monogram',
    },
    coverMessage: 'Thank you',
    events: [],
    peopleCame: 3,
    invitedPeople: 4,
    madeOn: '2027-06-20',
    songCount: 0,
    notes,
    noteCount: notes.length,
    songs: [],
    include: { came: false, notes: true, songs: false, details: false },
    size,
  }) as KeepsakeContent;

const manyNotes = (count: number, longEvery = 7) =>
  Array.from({ length: count }, (_, i) => ({
    text:
      i % longEvery === 3
        ? `Note ${i}: ${'a long and loving message '.repeat(30)}`
        : `Note ${i}: congratulations, ${'so happy '.repeat(1 + (i % 5))}`,
    from: i % 2 ? 'Tunde Adebayo' : 'Ngozi',
  }));

describe('Heirloom notes pages (e2e)', () => {
  it('keeps the three favourites first, then every other note on pages of cards', () => {
    const notes = manyNotes(60);
    const html = heirloomPage(content(notes));
    // One favourites page, as before, then continuation pages.
    expect(html.match(/class="hero"/g)).toHaveLength(1);
    expect(
      html.match(/What they wrote \(continued\)/g)!.length,
    ).toBeGreaterThan(2);
    expect(html.indexOf('class="hero"')).toBeLessThan(
      html.indexOf('(continued)'),
    );
    // Every note is in the book exactly once: none lost, none repeated.
    for (const note of notes) {
      expect(html.split(note.text).length - 1).toBe(1);
    }
  });

  it('puts a note too long for a card in a card of its own, and stays one page per note at most', () => {
    const notes = manyNotes(14);
    const html = heirloomPage(content(notes));
    expect(html).toMatch(/<blockquote class="wide">/);
    for (const note of notes) {
      expect(html.split(note.text).length - 1).toBe(1);
    }
  });

  it('shows only the favourite at phone size', () => {
    const html = heirloomPage(content(manyNotes(30), 'phone'));
    expect(html).not.toContain('(continued)');
    expect(html).not.toContain('cards more');
  });

  it('starts straight with cards when no note is short enough to be a favourite', () => {
    const notes = Array.from({ length: 5 }, (_, i) => ({
      text: `Long ${i}: ${'a long and loving message '.repeat(20)}`,
      from: 'Ngozi',
    }));
    const html = heirloomPage(content(notes));
    expect(html).not.toContain('class="hero"');
    // The first page of cards is not a "continued" one.
    expect(html).toMatch(/What they wrote\s*<\/h3>/);
    for (const note of notes) {
      expect(html.split(note.text).length - 1).toBe(1);
    }
  });
});
