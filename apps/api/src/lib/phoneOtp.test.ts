import assert from "node:assert/strict";
import crypto from "node:crypto";
import test from "node:test";
import {
  addressSchema,
  buyNowOrderSchema,
  buyNowQuoteSchema,
  createOrderSchema,
  emailOtpCodeSchema,
  emailOtpRequestSchema,
  emailOtpVerifySchema,
  guestCheckoutOtpVerifySchema,
  guestOrderLookupSchema,
  passwordResetOtpSchema,
  registerSchema,
} from "@dhanvantari/validation";
import { isOtpMatch } from "./phoneOtpCrypto.js";

process.env["OTP_HMAC_SECRET"] = "test-only-otp-secret";

test("registration requires a valid mobile number and email", () => {
  const account = { name: "Test Buyer", email: "buyer@example.com", phone: "9876543210", password: "StrongPass1" };
  assert.equal(registerSchema.safeParse(account).success, true);
  assert.equal(registerSchema.safeParse({ ...account, email: undefined }).success, false);
  assert.equal(registerSchema.safeParse({ ...account, email: "not-an-email" }).success, false);
  assert.equal(registerSchema.parse({ ...account, email: " BUYER@example.com " }).email, "buyer@example.com");
});

test("email OTP requests require a valid email and four-digit code", () => {
  assert.equal(emailOtpCodeSchema.safeParse({ code: "1234" }).success, true);
  assert.equal(emailOtpCodeSchema.safeParse({ code: "123" }).success, false);
  assert.equal(emailOtpRequestSchema.safeParse({ email: "buyer@example.com" }).success, true);
  assert.equal(emailOtpRequestSchema.safeParse({ email: "not-an-email" }).success, false);
  assert.equal(emailOtpVerifySchema.safeParse({ email: "buyer@example.com", code: "1234" }).success, true);
  assert.equal(emailOtpVerifySchema.safeParse({ email: "buyer@example.com", code: "123" }).success, false);
});

test("checkout orders require a delivery address and support COD only", () => {
  const order = {
    addressId: "00000000-0000-4000-8000-000000000001",
    paymentMethod: "COD",
  };
  assert.equal(createOrderSchema.safeParse(order).success, true);
  assert.equal(createOrderSchema.safeParse({ ...order, paymentMethod: "RAZORPAY" }).success, false);
});

test("guest Buy Now orders require an address and COD", () => {
  const productId = "00000000-0000-4000-8000-000000000001";
  const address = {
    name: "Test Buyer",
    phone: "9876543210",
    line1: "123 Main Street",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
  };
  assert.equal(buyNowQuoteSchema.safeParse({ productId }).success, true);
  assert.equal(buyNowQuoteSchema.safeParse({ productId, quantity: 0 }).success, false);
  assert.equal(
    buyNowOrderSchema.safeParse({
      productId,
      address,
      verificationId: "00000000-0000-4000-8000-000000000002",
      paymentMethod: "COD",
    }).success,
    true,
  );
  assert.equal(buyNowOrderSchema.safeParse({ productId, paymentMethod: "COD" }).success, false);
  assert.equal(
    buyNowOrderSchema.safeParse({ productId, address, paymentMethod: "RAZORPAY" }).success,
    false,
  );
});

test("guest OTP verification and order lookup require a valid phone and challenge", () => {
  const verificationId = "00000000-0000-4000-8000-000000000002";
  assert.equal(
    guestCheckoutOtpVerifySchema.safeParse({
      phone: "9876543210",
      code: "1234",
      challengeId: verificationId,
    }).success,
    true,
  );
  assert.equal(
    guestOrderLookupSchema.safeParse({
      orderNumber: "DHV-123-ABC123",
      phone: "9876543210",
      verificationId,
    }).success,
    true,
  );
  assert.equal(
    guestOrderLookupSchema.safeParse({
      orderNumber: "DHV-123-ABC123",
      phone: "123",
      verificationId,
    }).success,
    false,
  );
});

test("delivery addresses require a valid phone number", () => {
  const address = {
    name: "Test Buyer",
    phone: "9876543210",
    line1: "123 Main Street",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
  };
  assert.equal(addressSchema.safeParse(address).success, true);
  assert.equal(addressSchema.safeParse({ ...address, phone: "" }).success, false);
});

test("phone OTPs accept four digits and compare hashed values safely", () => {
  const code = "1234";
  const codeHash = crypto.createHmac("sha256", process.env["OTP_HMAC_SECRET"]!).update(code).digest("hex");
  assert.equal(isOtpMatch(code, codeHash), true);
  assert.equal(isOtpMatch("1235", codeHash), false);
  assert.equal(passwordResetOtpSchema.safeParse({ phone: "9876543210", code, password: "StrongPass1" }).success, true);
  assert.equal(passwordResetOtpSchema.safeParse({ phone: "9876543210", code: "123", password: "StrongPass1" }).success, false);
});
