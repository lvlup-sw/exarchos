/** Small real Git trees for settlement tests whose assertions concern custody or transactions. */
import { scopedRepository } from '../scoped-repository.js';

export async function settlementRepository(integrationBranch: string) {
  const scripts = { 'test:run': 'node -e ""', lint: 'node -e ""', typecheck: 'node -e ""' };
  const repository = await scopedRepository({
    integrationBranch,
    files: {
      'package.json': JSON.stringify({ name: 'settlement-fixture', private: true, scripts }),
      '.gitignore': '.remit.yml\n',
    },
  });
  const trees = new Map<string, string>();
  const addTask = async (taskId: string) => {
    if (trees.has(taskId)) return;
    const tree = await repository.worktreeFor(taskId, { [`src/${taskId}.mjs`]: 'export const result = true;\n' });
    await repository.land(taskId);
    trees.set(taskId, tree);
  };
  const treeOf = (taskId: string) => {
    const tree = trees.get(taskId);
    if (tree === undefined) throw new Error(`No fixture worktree for ${taskId}`);
    return tree;
  };
  return { ...repository, addTask, treeOf };
}
