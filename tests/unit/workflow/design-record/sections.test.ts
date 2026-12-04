/**
 * The headed sections of a design record: which headings count, the text of each, and stable ids.
 * @oracle-sources: ../../../../src/workflow/design-record/sections.ts, literal authored records
 */
import { describe, expect, it } from 'vitest';
import { designSectionsOf } from '../../../../src/workflow/design-record/sections.js';

const RECORD = [
  '# Title',
  'Intro text.',
  '## Design & Rationale',
  '### Problem Statement',
  'The problem.',
  '### DR-1: First requirement',
  'Requirement body.',
  '#### Detail of DR-1',
  'Detail text.',
  '### Chosen Approach',
  'The approach.',
  '## Decomposition',
  'Before the plan.',
  '```remit-plan-v1',
  '{"version":1}',
  '```',
  'After the plan.',
  '## Problem Statement',
  'A second heading with the same title.',
  '',
].join('\n');

describe('design record sections', () => {
  /** Requirement headings and the headings inside a requirement body are not sections. */
  it('Sections_SkipRequirementsAndTheirSubheadings', () => {
    expect(designSectionsOf(RECORD).map(section => section.title)).toEqual([
      'Title', 'Design & Rationale', 'Problem Statement', 'Chosen Approach', 'Decomposition', 'Problem Statement',
    ]);
  });

  /** A section holds its own text up to the next heading, without the typed plan block. */
  it('SectionText_StopsAtTheNextHeading_AndLeavesOutThePlan', () => {
    const sections = designSectionsOf(RECORD);
    expect(sections[0]?.text).toBe('Intro text.');
    expect(sections[1]?.text).toBe('');
    expect(sections[2]?.text).toBe('The problem.');
    expect(sections[4]?.text).toBe('Before the plan.\n\nAfter the plan.');
  });

  /** An id is the slug of the title. A repeated id and an id that a plan unit holds get the next number. */
  it('SectionIds_AreSlugs_AndRepeatsGetANumber', () => {
    expect(designSectionsOf(RECORD, new Set(['sec-title'])).map(section => section.id)).toEqual([
      'sec-title-2', 'sec-design-rationale', 'sec-problem-statement', 'sec-chosen-approach', 'sec-decomposition', 'sec-problem-statement-2',
    ]);
  });

  /** A heading outside the rationale region that looks like a requirement is an ordinary section. */
  it('RequirementLikeHeading_OutsideTheRegion_IsASection', () => {
    expect(designSectionsOf('## DR-9: Note\nText.\n')).toEqual([{ id: 'sec-dr-9-note', title: 'DR-9: Note', text: 'Text.' }]);
  });
});
