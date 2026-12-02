const test = require("node:test");
const assert = require("node:assert/strict");
const { canFulfillOrder } = require("../services/orderWorkflow");

test("online fulfillment requires confirmed payment", () => {
  assert.equal(canFulfillOrder({
    paymentMethod: "online",
    paymentStatus: "paid"
  }), true);
  assert.equal(canFulfillOrder({
    paymentMethod: "online",
    paymentStatus: "pending"
  }), false);
  assert.equal(canFulfillOrder({
    paymentMethod: "online",
    paymentStatus: "failed"
  }), false);
  assert.equal(canFulfillOrder({
    paymentMethod: "online",
    paymentStatus: "refunded"
  }), false);
});

test("COD fulfillment permits pending collection but blocks failed or refunded payment", () => {
  assert.equal(canFulfillOrder({
    paymentMethod: "cod",
    paymentStatus: "pending"
  }), true);
  assert.equal(canFulfillOrder({
    paymentMethod: "cod",
    paymentStatus: "paid"
  }), true);
  assert.equal(canFulfillOrder({
    paymentMethod: "cod",
    paymentStatus: "failed"
  }), false);
  assert.equal(canFulfillOrder({
    paymentMethod: "cod",
    paymentStatus: "refunded"
  }), false);
});

test("unknown and unpaid payment methods cannot be fulfilled", () => {
  assert.equal(canFulfillOrder({
    paymentMethod: "unpaid",
    paymentStatus: "pending"
  }), false);
  assert.equal(canFulfillOrder({
    paymentMethod: "unknown",
    paymentStatus: "paid"
  }), false);
});
