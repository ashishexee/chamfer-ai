import { describe, expect, it } from 'vitest';
import { estimateTextTokens } from '../../../../../backend/ai-server/src/services/llm';

describe('estimateTextTokens', () => {
  it('returns zero for empty text', () => {
    expect(estimateTextTokens('')).toBe(0);
  });

  it('estimates roughly one token per four characters', () => {
    expect(estimateTextTokens('abcd')).toBe(1);
    expect(estimateTextTokens('a'.repeat(9))).toBe(3);
  });
});
