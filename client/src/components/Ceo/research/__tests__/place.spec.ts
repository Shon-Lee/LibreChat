import { aop } from 'librechat-data-provider';
import { ELEMENT_NAMES, ELEMENT_PLACES, elementsIn } from '../elements';
import { CAP_SHEET, inputPlaces } from '../Engine';

const DOCS: aop.ArtifactId[] = [
  'today',
  'growth',
  'leaks',
  'data-chat',
  'sheet-1',
  'sheet-2',
  'sheet-3',
  'sheet-4',
  'sheet-5',
  'sheet-6',
  'sheet-7',
];

describe('placement by element id', () => {
  it('names and places every one of the 87 elements on at least one of the 11 documents', () => {
    expect(aop.ELEMENT_IDS).toHaveLength(87);
    for (const id of aop.ELEMENT_IDS) {
      expect(ELEMENT_NAMES[id]).toBeTruthy();
      expect(ELEMENT_PLACES[id].length).toBeGreaterThan(0);
      for (const doc of ELEMENT_PLACES[id]) {
        expect(DOCS).toContain(doc);
      }
    }
  });

  it('puts each element where the spec column "Hiện ở" says', () => {
    expect(elementsIn('sheet-7')).toEqual(expect.arrayContaining(['D2', 'D3', 'D4', 'D5']));
    expect(elementsIn('sheet-6')).toContain('E1');
    expect(elementsIn('growth')).toEqual(expect.arrayContaining(['A1', 'B1']));
    expect(elementsIn('today')).toContain('G7');
  });

  it('lists the elements of a document in framework order, with no repeats', () => {
    for (const doc of DOCS) {
      const ids = elementsIn(doc);
      expect(new Set(ids).size).toBe(ids.length);
      const order = ids.map((id) => aop.ELEMENT_IDS.indexOf(id));
      expect(order).toEqual([...order].sort((a, b) => a - b));
    }
  });

  it('shows each hard cap on the document that owns it', () => {
    expect(CAP_SHEET).toEqual({
      E1: 'sheet-6',
      E2: 'sheet-3',
      E3: 'sheet-5',
      E5: 'sheet-4',
      E9: 'sheet-4',
    });
  });

  it('routes base numbers by the plan line they feed', () => {
    expect(inputPlaces({ id: 'fact.revenue', kind: 'fact' })).toEqual(['sheet-1', 'data-chat']);
    expect(inputPlaces({ id: 'thr.t1', kind: 'threshold' })).toEqual(['sheet-7']);
    expect(inputPlaces({ id: 'x', kind: 'assumption', affects: 'finance.interest' })).toContain(
      'sheet-6',
    );
    expect(inputPlaces({ id: 'x', kind: 'assumption', affects: 'cost.energy' })).toContain(
      'sheet-5',
    );
    expect(inputPlaces({ id: 'revenue.growth', kind: 'assumption' })).toContain('sheet-2');
  });
});
