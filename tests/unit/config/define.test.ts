import { describe, it, expect } from 'vitest';
import { defineConfig } from '../../../src/config/define.js';
import type { ExarchosConfig } from '../../../src/config/define.js';

describe('defineConfig', () => {
  it('DefineConfig_EmptyConfig_ReturnsPassthrough', () => {
    const config: ExarchosConfig = {};

    const result = defineConfig(config);

    expect(result).toEqual({});
    expect(result).toBe(config);
  });

  it('DefineConfig_WithEventsAndViews_ReturnsPassthrough', () => {
    const config: ExarchosConfig = {
      events: { observed: { source: 'hook' } },
      views: { summary: { events: ['observed'], handler: './summary.js' } },
    };

    expect(defineConfig(config)).toBe(config);
  });
});
