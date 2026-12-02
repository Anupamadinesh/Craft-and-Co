import test from "node:test";
import assert from "node:assert/strict";
import { cartesianVariants, getVariationIssue } from "./variantBuilder.js";

test("generates distinct size and colour combinations", () => {
  const options = [
    {
      type: "Size",
      name: "Size",
      values: [
        { label: "Small", value: "Small" },
        { label: "Large", value: "Large" }
      ]
    },
    {
      type: "Colour",
      name: "Colour",
      values: [
        { label: "Sage", value: "Sage", color: "#317b48" },
        { label: "Clay", value: "Clay", color: "#b86f58" }
      ]
    }
  ];

  const variants = cartesianVariants(options);
  assert.equal(variants.length, 4);
  assert.equal(new Set(variants.map((variant) => JSON.stringify(variant))).size, 4);
  assert.deepEqual(variants[0], { size: "Small", colour: "Sage" });
});

test("does not generate combinations for incomplete or duplicate options", () => {
  const incomplete = [{ type: "Custom", name: "", values: [] }];
  assert.match(getVariationIssue(incomplete), /custom variation type/i);
  assert.deepEqual(cartesianVariants(incomplete), []);

  const duplicateValues = [{
    type: "Size",
    name: "Size",
    values: [
      { label: "Small", value: "Small" },
      { label: "small", value: "small" }
    ]
  }];
  assert.match(getVariationIssue(duplicateValues), /duplicate size value/i);
  assert.deepEqual(cartesianVariants(duplicateValues), []);
});
