import { expect, it } from 'vitest';
import { detectLayerEdges, runLayerBoundaryCensus } from '../../tools/conformance/src/censuses/layer-boundaries-seam.js';
import { lexModule } from '../../tools/test-helpers/module-lexer.js';

it('rejects generation imports outside the helper', () => {
  const source = [
    "import '../contract/sdk/seam.js';",
    "import '../contract/capsule/remit-capsule.js';",
    "import '../workflow/playbooks.js';",
    "import '../storage/index.js';",
  ].join('\n');
  const edges = detectLayerEdges('testgen/negative-control.ts', source, lexModule);
  const report = runLayerBoundaryCensus(edges);
  expect(report.diagnostics.filter((entry) => entry.code === 'FORBIDDEN_IMPORT').map((entry) => entry.targetModule))
    .toEqual(['contract/sdk/seam.ts', 'contract/capsule/remit-capsule.ts', 'workflow/playbooks.ts', 'storage/index.ts']);
});
