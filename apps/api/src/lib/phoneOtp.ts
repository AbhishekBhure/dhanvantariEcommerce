import crypto from "crypto";
import prisma from "./prisma.js";
import { AppError, BadRequestError } from "../middleware/errorHandler.js";
import { hashOtp } from "./phoneOtpCrypto.js";
import logger from "./logger.js";

export type PhoneOtpPurpose = "REGISTRATION" | "CHECKOUT" | "PASSWORD_RESET";

const OTP_LIFETIME_MS = 5 * 60 * 1000;
const RESEND_DELAY_MS = 60 * 1000;
const MAX_ATTEMPTS = 5;
function getStorefrontUrl(): string {
  return (
    process.env["STOREFRONT_URL"]
      ?.split(",")
      .map((url) => url.trim().replace(/\/$/, ""))
      .find((url) => url.startsWith("https://")) ??
    process.env["STOREFRONT_URL"]?.split(",")[0]?.trim() ??
    "http://localhost:3000"
  );
}

/*
async function sendSmsViaTextBee(phone: string, code: string): Promise<void> {
  const apiKey = process.env["TEXTBEE_API_KEY"]?.trim();
  if (!apiKey) {
    throw new Error("TextBee SMS is not configured");
  }

  const baseUrl = (
    process.env["TEXTBEE_BASE_URL"] || "https://api.textbee.dev/api/v1"
  ).replace(/\/+$/, "");
  let response: Response;
  try {
    response = await fetch(`${baseUrl}/gateway/send-sms`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: `Dhanvantari code: ${code}`,
        recipients: [`+91${phone}`],
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    logger.warn(
      { provider: "textbee", errorType: error instanceof Error ? error.name : "UnknownError" },
      "TextBee SMS request failed without a confirmed response; not retrying through another provider",
    );
    throw error;
  }

  if (!response.ok) {
    logger.warn(
      { provider: "textbee", statusCode: response.status },
      "TextBee rejected phone verification SMS",
    );
    throw new Error("TextBee rejected the SMS request");
  }
}
*/

async function sendSmsViaTwilio(
  phone: string,
  message: string,
  purpose: "verification" | "order confirmation" | "admin order notification",
  context: { orderNumber?: string } = {},
): Promise<void> {
  const accountSid = process.env["TWILIO_ACCOUNT_SID"];
  const authToken = process.env["TWILIO_AUTH_TOKEN"];
  const fromNumber = process.env["TWILIO_FROM_NUMBER"];
  if (!accountSid || !authToken || !fromNumber) {
    const missingConfig = [
      !accountSid && "TWILIO_ACCOUNT_SID",
      !authToken && "TWILIO_AUTH_TOKEN",
      !fromNumber && "TWILIO_FROM_NUMBER",
    ].filter((key): key is string => Boolean(key));
    logger.error(
      { purpose, ...context, missingConfig },
      "Twilio SMS is not configured",
    );
    throw new AppError("Twilio SMS is not configured", 503);
  }

  const body = new URLSearchParams({
    To: `+91${phone}`,
    From: fromNumber,
    Body: message,
  });
  let response: Response;
  try {
    response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(10000),
      },
    );
  } catch (error) {
    logger.warn(
      { purpose, ...context, errorType: error instanceof Error ? error.name : "UnknownError" },
      "Twilio SMS request failed before receiving a response",
    );
    throw new AppError(`Could not send the ${purpose} SMS. Please try again.`, 502);
  }
  if (!response.ok) {
    let twilioErrorCode: number | undefined;
    try {
      const payload = (await response.json()) as { code?: unknown };
      if (typeof payload.code === "number") twilioErrorCode = payload.code;
    } catch {
      // Twilio's response body is diagnostic only; the HTTP status is still logged.
    }
    logger.warn(
      { purpose, ...context, statusCode: response.status, twilioErrorCode },
      "Twilio rejected SMS",
    );
    throw new AppError(`Could not send the ${purpose} SMS. Please try again.`, 502);
  }

  try {
    const payload = (await response.json()) as { sid?: unknown; status?: unknown };
    logger.info(
      {
        purpose,
        ...context,
        messageSid: typeof payload.sid === "string" ? payload.sid : undefined,
        deliveryStatus: typeof payload.status === "string" ? payload.status : "accepted",
      },
      "Twilio accepted SMS request",
    );
  } catch {
    logger.warn(
      { purpose, ...context, statusCode: response.status },
      "Twilio accepted SMS but returned no readable message details",
    );
  }
}

export async function sendVerificationSms(phone: string, code: string): Promise<void> {
  await sendSmsViaTwilio(
    phone,
    `Dhanvantari verification code: ${code}. It expires in 5 minutes. Do not share this code with anyone.`,
    "verification",
  );
}

export async function sendOrderConfirmationSms(
  phone: string,
  order: { customerName: string; orderNumber: string; total: number },
): Promise<void> {
  const firstName =
    order.customerName.replace(/[\r\n\t]/g, " ").trim().split(/\s+/)[0] || "there";
  const trackUrl = `${getStorefrontUrl()}/track-order?orderNumber=${encodeURIComponent(order.orderNumber)}`;
  const message =
    `Dhanvantari: Hi ${firstName}, your COD order ${order.orderNumber} is confirmed. ` +
    `Amount due on delivery: INR ${order.total.toFixed(2)}. Track: ${trackUrl} Thank you for choosing us.`;
  await sendSmsViaTwilio(phone, message, "order confirmation");
}

export async function sendAdminOrderReceivedSms(
  phone: string,
  order: {
    customerName: string;
    customerPhone: string;
    orderNumber: string;
    itemCount: number;
    total: number;
  },
): Promise<void> {
  const firstName =
    order.customerName.replace(/[\r\n\t]/g, " ").trim().split(/\s+/)[0] || "Customer";
  const customerPhone = order.customerPhone.replace(/\D/g, "");
  const message =
    `Dhanvantari: NEW ORDER ${order.orderNumber} received. ${order.itemCount} unit(s), ` +
    `COD INR ${order.total.toFixed(2)}. ${firstName} +91${customerPhone}. Review admin email.`;
  await sendSmsViaTwilio(phone, message, "admin order notification", {
    orderNumber: order.orderNumber,
  });
}

export async function sendAdminOrderReceivedWhatsApp(
  phone: string,
  order: {
    customerName: string;
    customerPhone: string;
    orderNumber: string;
    items: { productName: string; quantity: number; variantName?: string | null }[];
    total: number;
  },
): Promise<void> {
  const accountSid = process.env["TWILIO_ACCOUNT_SID"];
  const authToken = process.env["TWILIO_AUTH_TOKEN"];
  if (!accountSid || !authToken) {
    const missingConfig = [
      !accountSid && "TWILIO_ACCOUNT_SID",
      !authToken && "TWILIO_AUTH_TOKEN",
    ].filter((key): key is string => Boolean(key));
    logger.error(
      { purpose: "admin order notification", orderNumber: order.orderNumber, missingConfig },
      "Twilio WhatsApp is not configured",
    );
    throw new AppError("Twilio WhatsApp is not configured", 503);
  }

  logger.info(
    {
      purpose: "admin order notification",
      orderNumber: order.orderNumber,
      itemCount: order.items.length,
      templateSid: "HX3bdd534db30778df6b17fae176f400d3",
    },
    "Sending administrator order notification through Twilio WhatsApp",
  );

  const customerName =
    order.customerName.replace(/[\r\n\t]/g, " ").trim() || "Customer";
  const customerPhoneDigits = order.customerPhone.replace(/\D/g, "");
  const customerPhone = customerPhoneDigits.startsWith("91") && customerPhoneDigits.length === 12
    ? `+${customerPhoneDigits}`
    : `+91${customerPhoneDigits}`;
  const items = order.items
    .map(({ productName, quantity, variantName }) => {
      const name = [productName, variantName].filter(Boolean).join(" ");
      return `${name.replace(/[\r\n\t]/g, " ").trim()} x${quantity}`;
    })
    .join(", ");
  const recipientDigits = phone.replace(/\D/g, "");
  const recipientPhone = recipientDigits.startsWith("91") && recipientDigits.length === 12
    ? `+${recipientDigits}`
    : `+91${recipientDigits}`;
  const body = new URLSearchParams({
    To: `whatsapp:${recipientPhone}`,
    From: "whatsapp:+17752272488",
    ContentSid: "HX3bdd534db30778df6b17fae176f400d3",
    ContentVariables: JSON.stringify({
      "1": order.orderNumber,
      "2": customerName,
      "3": customerPhone,
      "4": order.total.toFixed(2),
      "5": items,
    }),
  });

  let response: Response;
  try {
    response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        signal: AbortSignal.timeout(10000),
      },
    );
  } catch (error) {
    logger.warn(
      {
        purpose: "admin order notification",
        orderNumber: order.orderNumber,
        errorType: error instanceof Error ? error.name : "UnknownError",
      },
      "Twilio WhatsApp request failed before receiving a response",
    );
    throw new AppError("Could not send the admin order WhatsApp notification.", 502);
  }

  if (!response.ok) {
    let twilioErrorCode: number | string | undefined;
    let twilioErrorMessage: string | undefined;
    try {
      const payload = (await response.json()) as { code?: unknown; message?: unknown };
      if (typeof payload.code === "number" || typeof payload.code === "string") {
        twilioErrorCode = payload.code;
      }
      if (typeof payload.message === "string") {
        twilioErrorMessage = payload.message
          .replaceAll(recipientPhone, "[redacted phone]")
          .replaceAll(recipientDigits, "[redacted phone]");
      }
    } catch {
      // Twilio's response body is diagnostic only; the HTTP status is still logged.
    }
    logger.warn(
      {
        purpose: "admin order notification",
        orderNumber: order.orderNumber,
        statusCode: response.status,
        retryAfter: response.headers.get("Retry-After") ?? undefined,
        twilioErrorCode,
        twilioErrorMessage,
      },
      "Twilio rejected the admin order WhatsApp notification",
    );
    throw new AppError("Could not send the admin order WhatsApp notification.", 502);
  }

  try {
    const payload = (await response.json()) as { sid?: unknown; status?: unknown };
    logger.info(
      {
        purpose: "admin order notification",
        orderNumber: order.orderNumber,
        messageSid: typeof payload.sid === "string" ? payload.sid : undefined,
        deliveryStatus: typeof payload.status === "string" ? payload.status : "accepted",
      },
      "Twilio accepted admin order WhatsApp notification",
    );
  } catch {
    logger.warn(
      { purpose: "admin order notification", orderNumber: order.orderNumber },
      "Twilio accepted WhatsApp notification but returned no readable message details",
    );
  }
}

export async function issuePhoneOtp(
  userId: string | null,
  phone: string,
  purpose: PhoneOtpPurpose,
): Promise<string> {
  const now = new Date();
  const recent = await prisma.phoneVerification.findFirst({
    where: {
      userId,
      phone,
      purpose,
      createdAt: { gt: new Date(now.getTime() - RESEND_DELAY_MS) },
    },
    select: { id: true },
  });
  if (recent) throw new BadRequestError("Wait one minute before requesting another code.");

  const code = crypto.randomInt(1000, 10000).toString();
  const verification = await prisma.phoneVerification.create({
    data: {
      userId,
      phone,
      purpose,
      codeHash: hashOtp(code).toString("hex"),
      expiresAt: new Date(now.getTime() + OTP_LIFETIME_MS),
    },
  });

  try {
    await sendVerificationSms(phone, code);
  } catch (error) {
    await prisma.phoneVerification.delete({ where: { id: verification.id } });
    throw error;
  }
  return verification.id;
}

export const phoneOtpLimits = { maxAttempts: MAX_ATTEMPTS };
