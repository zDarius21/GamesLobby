import { applyOrder, moveCard, nearestSlot } from '../engine/handOrder';

describe('ordine della mano', () => {
  it('tiene l’ordine scelto e mette in fondo le carte nuove', () => {
    expect(applyOrder(['c', 'a', 'b'], ['a', 'b', 'c', 'd'])).toEqual(['c', 'a', 'b', 'd']);
    expect(applyOrder(['c', 'a', 'b'], ['a', 'c'])).toEqual(['c', 'a']);
  });

  it('sposta una carta in un altro posto', () => {
    expect(moveCard(['a', 'b', 'c', 'd'], 'a', 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveCard(['a', 'b', 'c', 'd'], 'd', 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveCard(['a', 'b', 'c'], 'b', 9)).toEqual(['a', 'c', 'b']);
  });

  it('trova il posto più vicino', () => {
    const slots = [0, 30, 60].map((x) => ({ x, y: 0 }));
    expect(nearestSlot(slots, { x: 40, y: 5 })).toBe(1);
    expect(nearestSlot(slots, { x: 100, y: 0 })).toBe(2);
  });
});
