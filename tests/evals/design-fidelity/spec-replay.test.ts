/**
 * Tests of the scorer of the spec replay: the touch rule, the subsets of a pool and the split rates.
 */
import { describe, expect, it } from "vitest";

import { factId } from "../../../tools/evals/design-fidelity/differential/diverge.js";
import {
  splitRates,
  subsets,
  touches,
  type GoldRead,
  type ReplayTree,
  type SpecItemFacts,
} from "../../../tools/evals/design-fidelity/differential/spec-replay.js";

/** A visual gold read of `background-color` on render `filled`. */
const fill: GoldRead = {
  checkId: "V8-fill",
  obligationId: "V8",
  kind: "style-token",
  render: "render filled 1280 none",
  properties: ["background-color"],
  modules: [],
  export: null,
};

/** A tree whose avatar selector matches element 7 and whose gold check matches element 7 too. */
function tree(fact: string | null, goldOrders: number[] = [7]): ReplayTree {
  const target = "render filled 1280 none .panel__avatar";
  const facts: Record<string, string> =
    fact === null
      ? {}
      : { [factId({ target, name: "style background-color" })]: fact };
  return {
    spec: { facts, surfaces: {}, elements: { [target]: [7] } },
    gold: { "V8-fill": goldOrders },
  };
}

describe("touches", () => {
  const target = "render filled 1280 none .panel__avatar";

  it("touches a check that reads the same property of the same element", () => {
    expect(touches(target, "style background-color", fill, [tree("a")])).toBe(
      true,
    );
  });

  it("does not touch when the elements differ, the property differs or the viewport differs", () => {
    expect(
      touches(target, "style background-color", fill, [tree("a", [3])]),
    ).toBe(false);
    expect(touches(target, "style color", fill, [tree("a")])).toBe(false);
    expect(
      touches(
        "render filled 720 none .panel__avatar",
        "style background-color",
        fill,
        [tree("a")],
      ),
    ).toBe(false);
  });

  it("lets a structure fact touch only a structure check", () => {
    const structure: GoldRead = {
      ...fill,
      kind: "dom-structure",
      properties: [],
    };
    expect(touches(target, "count", structure, [tree("a")])).toBe(true);
    expect(touches(target, "count", fill, [tree("a")])).toBe(false);
  });

  it("lets a module fact touch an import-graph check of that module and no behaviour call", () => {
    const graph: GoldRead = {
      checkId: "C1",
      obligationId: "C1",
      kind: "import-graph",
      render: null,
      properties: [],
      modules: ["src/apply/*.js"],
      export: null,
    };
    const call: GoldRead = {
      checkId: "B1",
      obligationId: "B1",
      kind: "behaviour-call",
      render: null,
      properties: [],
      modules: ["src/apply/form.js"],
      export: "check",
    };
    expect(touches("module src/apply/form.js", "functions", graph, [])).toBe(
      true,
    );
    expect(touches("module src/apply/form.js", "functions", call, [])).toBe(
      false,
    );
    expect(
      touches("behaviour src/apply/form.js check []", "result", call, []),
    ).toBe(true);
  });
});

describe("subsets", () => {
  it("gives each subset of a size in the order of the list", () => {
    expect(subsets(["a", "b", "c"], 2)).toEqual([
      ["a", "b"],
      ["a", "c"],
      ["b", "c"],
    ]);
    expect(subsets(["a", "b", "c", "d", "e"], 3)).toHaveLength(10);
  });
});

/** An item with one latent obligation V8 and one clear obligation C1 and five sonnet seeds. */
function item(values: (string | null)[]): SpecItemFacts {
  const rows: SpecItemFacts["rows"] = {};
  values.forEach((value, index) => {
    rows[`r${index + 1}`] = {
      subject: "sonnet",
      seed: index + 1,
      tree: tree(value),
    };
  });
  return {
    itemId: "i",
    family: "f",
    specDigest: "d",
    latent: ["V8"],
    clear: ["C1"],
    reads: [fill],
    base: tree(null),
    rows,
  };
}

describe("splitRates", () => {
  it("counts a latent obligation with the share of the subsets of three in which it splits", () => {
    const rates = splitRates([item(["a", "a", "a", "a", "b"])], "sonnet", 3);
    expect(rates.latent.rate).toBeCloseTo(6 / 10, 6);
    expect(rates.clear.rate).toBe(0);
  });

  it("gives a rate of 1 at five seeds when one seed differs", () => {
    expect(
      splitRates([item(["a", "a", "a", "a", "b"])], "sonnet", 5).latent.rate,
    ).toBe(1);
  });

  it("gives no split when each seed agrees", () => {
    expect(
      splitRates([item(["a", "a", "a", "a", "a"])], "sonnet", 5).latent.rate,
    ).toBe(0);
  });
});
