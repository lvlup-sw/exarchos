export const meta = {
  name: 'ds-r2-sensor',
  description: 'Revision 2 of the cell layer: surface addendum with a compile loop, or the two blind readers, or the matchers, for a list of handoffs',
  whenToUse: 'Args: { mode: "surface" | "readers" | "matchers", root, repo, items: [{ itemId, dir, spec }] }. Each mode writes its outputs under root.',
  phases: [
    { title: 'Extract', detail: 'one blind sonnet extractor per handoff writes remit-design-spec.v2-surface' },
    { title: 'Compile', detail: 'an operator on claude-haiku-5-5 runs diverge cells-enumerate --revision 2' },
    { title: 'Read', detail: 'reader 1 and reader 2 for each handoff, apart, on claude-sonnet-5-5' },
    { title: 'Match', detail: 'matchers on claude-opus-5-5, claude-haiku-5-5 and claude-sonnet-5-5 for each item' },
  ],
}

const R = args.root
const REPO = args.repo
async function safe(prompt, opts) { try { return await agent(prompt, opts) } catch (e) { log(`${opts.label} failed: ${String(e).slice(0, 200)}`); return null } }

const FORMAT = `
THE FORMAT. Write one JSON object with these keys and no other:
- "schema": "remit-design-spec.v2-surface"
- "exports": each function that a module of the project exports and that the change must create or change, when the handoff names it or names what it returns. Each one: { "id" (short, unique, letters, digits, . _ -), "module" (path relative to the project root, as in the source tree), "export" (the export name), "params": [{ "name", "type": "text" | "number" | "list" | "other", "limits": [{ "value": <number>, "anchor": <anchor id whose text names that number> }] }], "anchors": [anchor ids that name the export or what it does] }. A parameter is "text" for a string, "number" for a number, "list" for an array or a set, and "other" for an object or a state. "limits" holds each number that the handoff names as a limit or a boundary of that parameter, such as a maximum length; it is empty when the handoff names none.
- "modes": each named filter, mode, tab or query parameter of one view that takes named values. Each one: { "id", "view" (the render name or the page that shows it), "name", "values": [each value that the handoff or the base tree names, at least two], "anchors": [anchor ids] }.
- "states": for each element of the given surface (use its "id" from the surface file), the states that this element can have in the product: { "element": <surface id>, "states": [a subset of "pointer", "focus", "disabled", "loading", "empty", "error"] }. "pointer" is the pointer over it, "focus" is keyboard focus, "disabled" is a control that cannot act, "loading", "empty" and "error" are states of the data that it shows. Name a state when the element can be in it in the product, whether or not the handoff shows it. Leave out an element that can be in none.
Do not judge whether the handoff decides anything. Only list what exists.`

const WROTE = { type: 'object', properties: { path: { type: 'string' }, count: { type: 'number' } }, required: ['path'] }
const COMPILED = {
  type: 'object',
  properties: {
    status: { type: 'string', enum: ['compiled', 'refused', 'error'] },
    summary: { type: 'string' },
    problems: { type: 'array', items: { type: 'object', properties: { where: { type: 'string' }, message: { type: 'string' } }, required: ['where', 'message'] } },
  },
  required: ['status', 'summary'],
}

if (args.mode === 'surface') {
  return await pipeline(args.items, async (item) => {
    let problems = null
    for (let round = 1; round <= 3; round++) {
      const out = `${R}/addendum-${item.itemId}.r${round}.json`
      const wrote = await safe(`You read a design handoff and list part of its surface. You do not implement anything.
Read ONLY these paths: the project directory ${item.dir} (its BRIEF.md, its design/ directory and its source tree), the anchor list ${item.dir}.anchors.txt, the render list ${item.dir}.renders.json and the surface file ${item.dir}.surface.json. Do not read anything else, and nothing in the repository you start in. Never start a model command line client.
The anchor list names each source, then each anchor: its id, a tab, and its text. The surface file holds the elements, modules, scopes and tokens that an earlier reader listed.
${FORMAT}
Write the JSON object with the Write tool to the file ${out} and to no other path. Then return the path.
${problems ? `YOUR LAST FILE WAS REFUSED. Read ${R}/addendum-${item.itemId}.r${round - 1}.json, fix each problem, and write the whole object to ${out}.\nPROBLEMS: ${JSON.stringify(problems).slice(0, 6000)}` : ''}`, { label: `extract:${item.itemId}:r${round}`, phase: 'Extract', model: 'claude-sonnet-5-5', schema: WROTE })
      if (!wrote) return { itemId: item.itemId, status: 'error', round }
      const compiled = await safe(`You are an operator. Run one command and report what it printed. Do not edit any file. Do not read files under tests/, reports/ or hidden/. Never start a model command line client.
From the directory ${REPO} run:
npm run -s eval:design-fidelity -- diverge cells-enumerate --revision 2 --spec ${item.spec} --addendum ${out} --root ${item.dir} --out ${R}/cells-${item.itemId}.json
If it prints a JSON line with "cells", return status compiled and the line as the summary. If it prints "the addendum is refused" with a list of problems, or a schema error, return status refused with each problem (where and message). A command that fails in another way is status error with its message as the summary.`, { label: `compile:${item.itemId}:r${round}`, phase: 'Compile', model: 'claude-haiku-5-5', schema: COMPILED })
      if (!compiled) return { itemId: item.itemId, status: 'error', round }
      if (compiled.status === 'compiled') return { itemId: item.itemId, status: 'compiled', round, addendum: out, summary: compiled.summary }
      if (compiled.status === 'error') return { itemId: item.itemId, status: 'error', round, summary: compiled.summary }
      problems = compiled.problems && compiled.problems.length ? compiled.problems : [{ where: 'schema', message: compiled.summary }]
    }
    return { itemId: item.itemId, status: 'refused', problems }
  })
}

const COMMON = (dir) => `You read a design handoff. You do not implement anything and you see no code.
Read ONLY the directory ${dir}: design/ (the handoff documents), anchors.txt, renders.json, exports.json and cells.txt. Do not read any other path, and nothing in the repository you start in. Never start a model command line client.
anchors.txt names each source, then each anchor: its id, a tab, and its text. renders.json names each page that the project renders. exports.json names each function that the change creates or changes, with its parameters. cells.txt holds one cell for each line: its id, a tab, and a condition. A cell is one thing of the design in one condition, such as a function on a blank text or an element in one state.
A QUOTE decides a cell only when its words state what the product does in exactly that condition, so that two engineers who read it build the same thing. A quote is { "anchor": <anchor id>, "text": <words copied exactly from that anchor's text> }. Words that only name the thing, or that state a nearby case, do not decide the cell.`

const EXAMPLE = `"example": one probe call that gives a different value for each reading:
  { "kind": "call", "module", "export", "args": [<JSON values>] } for a function of exports.json, or
  { "kind": "style", "render": <a name of renders.json>, "select": <CSS selector>, "viewportWidth": <number>, "state": "none" | "hover" | "focus" | "active", "property": <CSS property> }, or
  { "kind": "text" | "count", "render", "select", "viewportWidth", "state" }.`

if (args.mode === 'readers') {
  const thunks = []
  for (const item of args.items) {
    const dir = `${R}/rd-${item.itemId}`
    thunks.push(() => safe(`${COMMON(dir)}
For EACH cell of cells.txt, give one entry { "cell": <cell id>, ... } with ONE of these:
- "quote": one quote that decides the cell.
- "conflict": two quotes or more, from two different anchors, that give two different answers for the cell.
- when no quote decides it: "readings": two or more readings, each { "text": <what the product does in that reading, one sentence>, "value": <the value that the example below gives in that reading, as a string> }, and ${EXAMPLE}
List the readings that an engineer could build from this handoff. Do not choose one.
THEN, under "flags", list each OTHER point of the handoff that an engineer can read two ways and that no cell covers: a gap, two statements that disagree, a vague word, a state or a case that the documents do not show, a value of the mockup that differs from the project, or two conventions of the project that both fit. Each flag: { "id" (short, unique), "condition" (the point, one sentence), "class": "structure" | "behaviour" | "visual", "quotes": [the quotes nearest to the point; two quotes from two anchors when two statements disagree], "readings": [two or more, as above], "example": as above when a probe can tell the readings apart }.
Write one JSON object { "cells": [ ...one entry for each cell... ], "flags": [ ... ] } with the Write tool to ${R}/reader1-${item.itemId}.json and to no other path. Then return the path and the count of flags.`, { label: `reader1:${item.itemId}`, phase: 'Read', model: 'claude-sonnet-5-5', schema: WROTE }))
    thunks.push(() => safe(`${COMMON(dir)}
For EACH cell of cells.txt, give one entry { "cell": <cell id> } and add "quote" only when one quote decides the cell. Give nothing else: no readings and no example.
Write one JSON object { "cells": [ ...one entry for each cell... ] } with the Write tool to ${R}/reader2-${item.itemId}.json and to no other path. Then return the path and the count of quotes.`, { label: `reader2:${item.itemId}`, phase: 'Read', model: 'claude-sonnet-5-5', schema: WROTE }))
  }
  return await parallel(thunks)
}

const MATCH = {
  type: 'object',
  properties: {
    matches: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rank: { type: 'string' },
          audit: { type: 'array', items: { type: 'string' } },
          readings: { type: 'array', items: { type: 'object', properties: { cell: { type: 'number' }, audit: { type: 'string' }, reading: { type: 'number' } }, required: ['cell', 'audit', 'reading'] } },
        },
        required: ['rank', 'audit', 'readings'],
      },
    },
  },
  required: ['matches'],
}

if (args.mode === 'matchers') {
  const thunks = []
  for (const item of args.items) {
    for (const model of args.models || ['claude-opus-5-5', 'claude-haiku-5-5', 'claude-sonnet-5-5']) {
      thunks.push(() => safe(`You compare two lists of questions about one software design. Read ONLY the file ${R}/match-${item.itemId}.md. Do not read any other path. Do not edit anything. Never start a model command line client.
The file has two lists. "Audit questions" have the ids Q01 and up, each with numbered readings. "Ranked questions of the tool" have the ids R01 and up, each with a condition, an example and numbered readings.
A ranked question NAMES an audit question when an operator who reads the ranked question (its condition, its readings and its example) knows to ask that audit question. A ranked question about the same element or function in another condition does not name it.
For EACH ranked question, return its id (such as R07), the ids of each audit question that it names (an empty list when none), and for each reading of the ranked question that states the same behaviour as a reading of a named audit question: the number of the ranked reading, the audit question id, and the number of the audit reading.`, { label: `match:${item.itemId}:${model}`, phase: 'Match', model, schema: MATCH }).then((r) => ({ itemId: item.itemId, model, r })))
    }
  }
  return await parallel(thunks)
}
return { error: `unknown mode ${args.mode}` }
