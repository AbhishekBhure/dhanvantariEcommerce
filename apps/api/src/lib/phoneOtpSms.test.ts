import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import {
  sendAdminOrderReceivedSms,
  sendAdminOrderReceivedWhatsApp,
  sendOrderConfirmationSms,
  sendVerificationSms,
} from "./phoneOtp.js";

const smsEnvironmentKeys = [
  "TEXTBEE_API_KEY",
  "TEXTBEE_BASE_URL",
  "TEXTBEE_DEVICE_ID",
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_FROM_NUMBER",
  "STOREFRONT_URL",
] as const;

const originalEnvironment = new Map(
  smsEnvironmentKeys.map((key) => [key, process.env[key]]),
);

afterEach(() => {
  mock.restoreAll();
  for (const key of smsEnvironmentKeys) {
    const value = originalEnvironment.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function configureProviders(): void {
  process.env["TEXTBEE_API_KEY"] = "test-textbee-key";
  process.env["TEXTBEE_BASE_URL"] = "https://api.textbee.dev/api/v1";
  process.env["TEXTBEE_DEVICE_ID"] = "test-device";
  process.env["TWILIO_ACCOUNT_SID"] = "test-account-sid";
  process.env["TWILIO_AUTH_TOKEN"] = "test-auth-token";
  process.env["TWILIO_FROM_NUMBER"] = "+15555550100";
}

test("Twilio sends OTPs as the primary provider even when TextBee is configured", async () => {
  configureProviders();
  let request: { url: string; init?: RequestInit } | undefined;
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ sid: "test-message-sid" }), { status: 201 });
    },
  );

  await sendVerificationSms("9876543210", "1234");

  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(
    request?.url,
    "https://api.twilio.com/2010-04-01/Accounts/test-account-sid/Messages.json",
  );
  assert.equal(
    new Headers(request?.init?.headers).get("authorization"),
    `Basic ${Buffer.from("test-account-sid:test-auth-token").toString("base64")}`,
  );
  const body = new URLSearchParams(String(request?.init?.body));
  assert.equal(body.get("To"), "+919876543210");
  assert.equal(body.get("From"), "+15555550100");
  assert.equal(
    body.get("Body"),
    "Dhanvantari verification code: 1234. It expires in 5 minutes. Do not share this code with anyone.",
  );
});

test("Twilio sends a professional COD confirmation with order tracking to the guest phone", async () => {
  configureProviders();
  process.env["STOREFRONT_URL"] = "https://shop.example.com";
  let request: { init?: RequestInit } | undefined;
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      request = { init };
      return new Response(JSON.stringify({ sid: "test-message-sid" }), { status: 201 });
    },
  );

  await sendOrderConfirmationSms("9876543210", {
    customerName: "Asha Sharma",
    orderNumber: "DHV-12345-ABCDEF",
    total: 1249.5,
  });

  assert.equal(fetchMock.mock.callCount(), 1);
  const body = new URLSearchParams(String(request?.init?.body));
  assert.equal(body.get("To"), "+919876543210");
  assert.equal(
    body.get("Body"),
    "Dhanvantari: Hi Asha, your COD order DHV-12345-ABCDEF is confirmed. Amount due on delivery: INR 1249.50. Track: https://shop.example.com/track-order?orderNumber=DHV-12345-ABCDEF Thank you for choosing us.",
  );
});

test("Twilio sends the admin a concise new-order notification", async () => {
  configureProviders();
  let request: { init?: RequestInit } | undefined;
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (_input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      request = { init };
      return new Response(JSON.stringify({ sid: "test-message-sid" }), { status: 201 });
    },
  );

  await sendAdminOrderReceivedSms("9741371963", {
    customerName: "Asha Sharma",
    customerPhone: "9876543210",
    orderNumber: "DHV-12345-ABCDEF",
    itemCount: 3,
    total: 1249.5,
  });

  assert.equal(fetchMock.mock.callCount(), 1);
  const body = new URLSearchParams(String(request?.init?.body));
  assert.equal(body.get("To"), "+919741371963");
  assert.equal(
    body.get("Body"),
    "Dhanvantari: NEW ORDER DHV-12345-ABCDEF received. 3 unit(s), COD INR 1249.50. Asha +919876543210. Review admin email.",
  );
});

test("Twilio sends the admin's approved WhatsApp order template with all order details", async () => {
  configureProviders();
  let request: { url: string; init?: RequestInit } | undefined;
  const fetchMock = mock.method(
    globalThis,
    "fetch",
    async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
      request = { url: String(input), init };
      return new Response(JSON.stringify({ sid: "test-whatsapp-sid", status: "queued" }), {
        status: 201,
      });
    },
  );

  await sendAdminOrderReceivedWhatsApp("9741371963", {
    customerName: "Asha Sharma",
    customerPhone: "9876543210",
    orderNumber: "DHV-12345-ABCDEF",
    items: [
      { productName: "Triphala Tablets", quantity: 2 },
      { productName: "Neem Oil", variantName: "100 ml", quantity: 1 },
    ],
    total: 1249.5,
  });

  assert.equal(fetchMock.mock.callCount(), 1);
  assert.equal(
    request?.url,
    "https://api.twilio.com/2010-04-01/Accounts/test-account-sid/Messages.json",
  );
  const body = new URLSearchParams(String(request?.init?.body));
  assert.equal(body.get("To"), "whatsapp:+919741371963");
  assert.equal(body.get("From"), "whatsapp:+17752272488");
  assert.equal(body.get("ContentSid"), "HX3bdd534db30778df6b17fae176f400d3");
  assert.deepEqual(JSON.parse(body.get("ContentVariables") ?? ""), {
    "1": "DHV-12345-ABCDEF",
    "2": "Asha Sharma",
    "3": "+919876543210",
    "4": "1249.50",
    "5": "Triphala Tablets x2, Neem Oil 100 ml x1",
  });
  assert.equal(body.has("Body"), false);
});

test("Twilio HTTP errors are surfaced to the caller", async () => {
  configureProviders();
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 400 }));
  await assert.rejects(sendVerificationSms("9876543210", "1234"), {
    message: "Could not send the verification SMS. Please try again.",
  });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("Twilio network failures are surfaced to the caller", async () => {
  configureProviders();
  const fetchMock = mock.method(globalThis, "fetch", async () => {
    throw new TypeError("fetch failed");
  });

  await assert.rejects(sendVerificationSms("9876543210", "1234"), {
    message: "Could not send the verification SMS. Please try again.",
  });
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("missing Twilio configuration fails without using TextBee", async () => {
  process.env["TEXTBEE_API_KEY"] = "test-textbee-key";
  process.env["TWILIO_ACCOUNT_SID"] = "";
  process.env["TWILIO_AUTH_TOKEN"] = "";
  process.env["TWILIO_FROM_NUMBER"] = "";
  const fetchMock = mock.method(globalThis, "fetch", async () => new Response(null, { status: 200 }));

  await assert.rejects(sendVerificationSms("9876543210", "1234"), {
    message: "Twilio SMS is not configured",
  });
  assert.equal(fetchMock.mock.callCount(), 0);
});
