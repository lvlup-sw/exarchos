import { describe, it, expect } from 'vitest';
import { resolveSchemaRef, listSchemas, resolveEmissionCatalog } from '../../../../src/adapters/cli/schema-introspection.js';

describe('resolveSchemaRef', () => {
  it('ResolveSchemaRef_ValidRef_ReturnsJsonSchema', () => {
    const jsonSchema = resolveSchemaRef('feedback');

    expect(jsonSchema).toBeDefined();
    expect(jsonSchema.type).toBe('object');
    expect(jsonSchema.properties).toBeDefined();

    const props = jsonSchema.properties as Record<string, unknown>;
    expect(props.message).toBeDefined();
    expect(props.sessionContext).toBeDefined();
  });

  it('ResolveSchemaRef_InvalidRef_ThrowsError', () => {
    expect(() => resolveSchemaRef('nonexistent')).toThrow(
      /Verb "nonexistent" not found/,
    );
  });

  it('ResolveSchemaRef_UnknownVerb_ThrowsError', () => {
    expect(() => resolveSchemaRef('bogus')).toThrow(
      /Verb "bogus" not found/,
    );
  });

  it('ResolveSchemaRef_Describe_ReturnsJsonSchema', () => {
    const jsonSchema = resolveSchemaRef('describe');

    expect(jsonSchema).toBeDefined();
    expect(jsonSchema.type).toBe('object');

    const props = jsonSchema.properties as Record<string, unknown>;
    expect(props.eventTypes).toBeDefined();
    expect(props.emissionGuide).toBeDefined();
  });

  it('ResolveSchemaRef_RetiredEventAppend_ThrowsError', () => {
    expect(() => resolveSchemaRef('append')).toThrow(/Verb "append" not found/);
  });
});

describe('listSchemas', () => {
  /** The workflow tool keeps `feedback` and `describe`. The surface holds no phase writer. */
  it('ListSchemas_ReturnsAllToolsAndActions', () => {
    const schemas = listSchemas();

    expect(schemas).toHaveLength(1);

    const toolNames = schemas.map((s) => s.tool);
    expect(toolNames).toEqual(['remit']);

    const workflow = schemas[0]!;
    const actionNames = workflow.actions.map((a) => a.name);
    expect(actionNames).toEqual([
      'doctor', 'onboard', 'prepare', 'read_prepared_capsule', 'settle',
      'feedback', 'inspect', 'export', 'describe',
    ]);

    for (const tool of schemas) {
      for (const action of tool.actions) {
        expect(action.name).toBeTruthy();
        expect(action.description).toBeTruthy();
      }
    }
  });

  /**
   * The CLI surface lists the full registry. Each entry carries a `hidden` flag, so a renderer can mark a tool as operator-only.
   * No registered tool is hidden after the sync tool is deleted, so each entry is visible.
   */
  it('ListSchemas_TagsHiddenTools_PreservingTierModel', () => {
    const schemas = listSchemas();

    expect(schemas.filter((s) => s.hidden)).toEqual([]);

    for (const visibleName of ['remit']) {
      const tool = schemas.find((s) => s.tool === visibleName);
      expect(tool, `${visibleName} must be present in CLI listSchemas()`).toBeDefined();
      expect(tool!.hidden).toBe(false);
    }
  });
});

describe('resolveEmissionCatalog', () => {
  it('ResolveEmissionCatalog_ReturnsCatalog', () => {
    const result = resolveEmissionCatalog();
    expect(result).toHaveProperty('types');
    expect(result).toHaveProperty('bySource');
    expect(result).toHaveProperty('totalCount');
    expect(result.totalCount).toBeGreaterThan(0);
    expect(result.bySource.auto.length).toBeGreaterThan(0);
    expect(result.bySource.model).toEqual([]);
    for (const type of ['review.completed', 'task.progressed', 'worktree.created']) {
      expect(result.bySource.retired).toContain(type);
      expect(result.types[type]).toEqual({ source: 'retired', isBuiltIn: true, hasSchema: true });
    }
  });
});
