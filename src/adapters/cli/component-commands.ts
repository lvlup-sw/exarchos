/** Runs the CLI commands that read or install optional resources without opening the workflow store. */
export async function runComponentCommand(command: 'skills' | 'testgen', args: string[]): Promise<number> {
  if (command === 'skills') {
    const { runSkillLibrary } = await import('../../install/build-skills/library.js');
    return runSkillLibrary(args);
  }

  const { runTestgenComponent } = await import('../../install/testgen-component.js');
  return runTestgenComponent(args);
}
