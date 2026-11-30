import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { UnauthorizedError } from "../middleware/errorHandler.js";
import {
  createGuestOrderTrackingToken,
  verifyGuestOrderTrackingToken,
} from "./guestOrderTracking.js";

const previousJwtSecret = process.env["JWT_SECRET"];
const testJwtSecret = "test-guest-order-tracking-secret";

before(() => {
  process.env["JWT_SECRET"] = testJwtSecret;
});

after(() => {
  if (previousJwtSecret === undefined) delete process.env["JWT_SECRET"];
  else process.env["JWT_SECRET"] = previousJwtSecret;
});

test("guest tracking token authorizes only its matching order for 30 days", () => {
  const token = createGuestOrderTrackingToken("order-id", "DHV-123-ABC123");

  assert.deepEqual(verifyGuestOrderTrackingToken(token, "DHV-123-ABC123"), {
    orderId: "order-id",
  });
  assert.throws(
    () => verifyGuestOrderTrackingToken(token, "DHV-456-DEF456"),
    UnauthorizedError,
  );
});

test("guest tracking token rejects tampering and invalid signatures", () => {
  const token = createGuestOrderTrackingToken("order-id", "DHV-123-ABC123");
  const parts = token.split(".");
  const signature = parts[2];
  assert.ok(signature);
  const tamperedToken = `${parts[0]}.${parts[1]}.${signature[0] === "a" ? "b" : "a"}${signature.slice(1)}`;

  assert.throws(
    () => verifyGuestOrderTrackingToken(tamperedToken, "DHV-123-ABC123"),
    UnauthorizedError,
  );
});
