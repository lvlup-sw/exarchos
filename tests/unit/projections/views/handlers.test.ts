import { describe, it, expect, beforeEach } from 'vitest';
import {
  getOrCreateMaterializer,
  resetMaterializerCache,
} from '../../../../src/projections/views/tools.js';

describe('Materializer Cache', () => {
  beforeEach(() => {
    resetMaterializerCache();
  });

  it('returns same materializer for same stateDir', () => {
    const mat1 = getOrCreateMaterializer('/tmp/dir-A');
    const mat2 = getOrCreateMaterializer('/tmp/dir-A');
    expect(mat1).toBe(mat2);
  });

  it('creates new materializer when stateDir changes', () => {
    const matA = getOrCreateMaterializer('/tmp/dir-A');
    const matB = getOrCreateMaterializer('/tmp/dir-B');
    expect(matA).not.toBe(matB);
  });
});
