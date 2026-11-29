/**
 * The published module path of the view materializer. Consumers import from here.
 * The materializer holds only the workflow-state fold. This file holds no handler and only re-exports.
 */

export { getOrCreateMaterializer, resetMaterializerCache } from './handlers/materializer.js';
