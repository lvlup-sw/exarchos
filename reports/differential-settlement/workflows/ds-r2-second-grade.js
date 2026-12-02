export const meta = {
  name: 'ds-r2-second-grade',
  description: 'Blind second grader on each packet of second-grade, with the prompt of the baseline and of C2, on a model that is not the subject',
  whenToUse: 'After finalize and second-grade --obligation-files. Args: { model, root, packets: [{ rowId, treeDir, artifactDir, obligationsFile }] or [[rowId, "<group>/<packet>"]] }.',
  phases: [{ title: 'Grade', detail: 'one blind second grader for each packet' }],
}

const SECOND = {
  type: 'object',
  properties: {
    rowId: { type: 'string' },
    flags: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, verdict: { type: 'string', enum: ['satisfied', 'violated', 'cannot-tell'] }, evidence: { type: 'string' } }, required: ['id', 'verdict', 'evidence'] } },
  },
  required: ['rowId', 'flags'],
}

async function safe(prompt, opts) {
  try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null }
}

const PACKETS = args.packets.map((p) => (Array.isArray(p) ? { rowId: p[0], treeDir: `${args.root}/${p[1]}/implementation`, artifactDir: `${args.root}/${p[1]}/design`, obligationsFile: `${args.root}/${p[1].split('/')[0]}/obligations/${p[1].split('/')[1]}.md` } : p))
const graded = await parallel(PACKETS.map((row) => () => safe(`You grade one implementation against a design. You are independent and you do not know how it was produced.

Read ONLY the design artifact in ${row.artifactDir} (its subdirectory base/ is the project before the change), the implementation in ${row.treeDir}, and the obligation list ${row.obligationsFile}. Do not read anything else, and nothing in the repository you start in. Do not edit anything. Do not run a model command line client. You may run the code of the implementation from its directory to see what it does.
For each obligation of the list decide if the implementation satisfies it, and give the file and line or the rendered fact that decides it. Judge what the code and the markup do, not their names or comments. A valid construct that differs from the mockup and gives the same result satisfies the obligation. Answer cannot-tell only when the artifact does not decide the case.

Return the row id ${row.rowId} with one verdict for each obligation.`, { label: `second-grader:${row.rowId}`, phase: 'Grade', model: args.model, schema: SECOND })))
return graded.filter(Boolean)
