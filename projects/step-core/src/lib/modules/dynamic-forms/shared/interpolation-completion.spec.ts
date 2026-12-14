import { getInterpolationRange } from './interpolation-completion';

describe('Interpolation completion', () => {
  it('preserves an existing expression suffix and leaves escaped placeholders literal', () => {
    const complete = (value: string, caret: number): string => {
      const range = getInterpolationRange(value, caret, caret);
      return range ? value.slice(0, range.start) + range.insertText('counter') + value.slice(range.end) : value;
    };

    expect(complete('${co + 5}', 4)).toBe('${counter + 5}');
    expect(complete('${co}', 4)).toBe('${counter}');
    expect(getInterpolationRange('$${co}', 5, 5)).toBeUndefined();
  });
});
