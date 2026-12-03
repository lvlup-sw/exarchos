export const meta = {
  name: 'ds-short-list-label',
  description: 'One blind label agent on claude-sonnet-5-5 for each handoff gives each open point a kind, for the triage of T-design-time-record.md',
  whenToUse: 'Args: { root, items: [itemId] }. Each handoff has a folder root/rd-<itemId> with design/, anchors.txt, renders.json, exports.json and points.md.',
  phases: [{ title: 'Label', detail: 'one agent on claude-sonnet-5-5 for each handoff' }],
}

const SCHEMA = {
  type: 'object',
  properties: {
    labels: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          rank: { type: 'string' },
          kind: { type: 'string', enum: ['state-not-shown', 'stale-mockup', 'omitted', 'vague', 'conflict', 'two-conventions', 'scope', 'decided', 'other'] },
        },
        required: ['rank', 'kind'],
      },
    },
  },
  required: ['labels'],
}

const thunks = args.items.map((itemId) => () =>
  agent(`You read a design handoff and a list of its open points. You do not implement anything and you see no code.
Read ONLY the directory ${args.root}/rd-${itemId}: design/ (the handoff documents), anchors.txt, renders.json, exports.json and points.md. Do not read any other path, and nothing in the repository you start in. Do not edit anything. Never start a model command line client.
points.md lists open points with the ids R01 and up. Each point has a condition, an example and two readings or more.
Give EACH point exactly one kind. Choose the first kind of this list that fits:
- "conflict": two statements of the handoff documents give two different answers for the point.
- "stale-mockup": a value or a text of the mockup differs from what another document or the project names for the same thing.
- "state-not-shown": the point is a state or a case of an element or a view that the documents do not show, such as the pointer over it, keyboard focus, disabled, loading, empty or error.
- "two-conventions": the project has two existing ways to do the thing, and the documents do not say which one applies.
- "scope": the point is about which files, modules or tests the change touches, or where new code goes.
- "vague": the documents state the point with words that have no exact meaning.
- "omitted": the documents say nothing about a behaviour or a case that the change must have, such as an input at an edge or two options together.
- "decided": the documents state the answer plainly, so the point is not open.
- "other": none of the kinds above.
Return one entry for each point: its id (such as R07) and its kind.`, { label: `label:${itemId}`, phase: 'Label', model: 'claude-sonnet-5-5', schema: SCHEMA })
    .then((r) => ({ itemId, r }))
    .catch((e) => { log(`label:${itemId} failed: ${String(e).slice(0, 200)}`); return null }))
return await parallel(thunks)
