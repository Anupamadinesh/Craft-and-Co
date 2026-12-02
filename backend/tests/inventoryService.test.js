const test = require("node:test");
const assert = require("node:assert/strict");
const {
  classifyStock,
  validateQuantity
} = require("../services/inventoryService");

test("classifies inventory at the zero, low-stock, and in-stock boundaries", () => {
  assert.equal(classifyStock(0), "out-of-stock");
  assert.equal(classifyStock(1), "low-stock");
  assert.equal(classifyStock(4), "low-stock");
  assert.equal(classifyStock(5), "in-stock");
});

test("accepts only positive safe-integer adjustment quantities", () => {
  assert.doesNotThrow(() => validateQuantity(1));
  assert.throws(() => validateQuantity(0), { status: 400 });
  assert.throws(() => validateQuantity(-1), { status: 400 });
  assert.throws(() => validateQuantity(1.5), { status: 400 });
  assert.throws(() => validateQuantity(Number.MAX_SAFE_INTEGER + 1), {
    status: 400
  });
  assert.throws(() => validateQuantity("2"), { status: 400 });
});
