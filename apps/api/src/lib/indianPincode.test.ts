import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { AppError, BadRequestError } from "../middleware/errorHandler.js";
import { getIndianPincodeOffices } from "./indianPincode.js";

afterEach(() => {
  mock.restoreAll();
});

test("looks up postal offices for a valid Indian pincode", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async (input: Parameters<typeof fetch>[0]) => {
    assert.equal(String(input), "https://api.postalpincode.in/pincode/560095");
    return new Response(JSON.stringify([{
      Status: "Success",
      PostOffice: [{ Name: "Koramangala VI Bk", District: "Bangalore", State: "Karnataka" }],
    }]), { status: 200 });
  });

  const offices = await getIndianPincodeOffices("560095");

  assert.equal(offices[0]?.District, "Bangalore");
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("rejects malformed pincodes without calling the postal service", async () => {
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null));

  await assert.rejects(getIndianPincodeOffices("56095"), BadRequestError);
  assert.equal(fetchMock.mock.callCount(), 0);
});

test("reports the postal service as unavailable when its request fails", async () => {
  mock.method(globalThis, "fetch", async () => {
    throw new TypeError("fetch failed");
  });

  await assert.rejects(
    getIndianPincodeOffices("560095"),
    (error: unknown) => error instanceof AppError && error.statusCode === 502,
  );
});
