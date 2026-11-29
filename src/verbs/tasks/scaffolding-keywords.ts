/**
 * The keyword set of the router that recommends the scaffolder agent for a plan task.
 */

/**
 * Matches plan-task titles in `prepare-delegation.ts`. Each token must be
 * specific to scaffolding. A broad token such as 'format' misclassifies
 * substantive tasks as scaffolding work.
 */
export const TASK_SCAFFOLDING_KEYWORDS: readonly string[] = [
  'stub',
  'boilerplate',
  'type def',
  'interface',
  'scaffold',
];
