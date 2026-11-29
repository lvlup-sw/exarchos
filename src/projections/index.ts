/**
 * Public barrel for the `projections/` module.
 *
 * It re-exports the reducer contract and the immutability test helper.
 * The side-effect imports register the concrete projections with `defaultRegistry` at module load.
 */
import './workflow-state/index.js';
import '../verbs/worktree/projections/index.js';

export type { ProjectionReducer } from './types.js';
export { assertReducerImmutable } from './testing.js';
