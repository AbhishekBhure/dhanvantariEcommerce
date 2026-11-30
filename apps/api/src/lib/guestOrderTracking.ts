import type { Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { AppError, UnauthorizedError } from "../middleware/errorHandler.js";

export const GUEST_ORDER_TRACKING_COOKIE = "guest_order_tracking";
export const GUEST_ORDER_TRACKING_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const GUEST_ORDER_TRACKING_AUDIENCE = "guest-order-tracking";

function getJwtSecret(): string {
  const secret = process.env["JWT_SECRET"];
  if (!secret) throw new AppError("JWT_SECRET not configured", 500);
  return secret;
}

export function createGuestOrderTrackingToken(
  orderId: string,
  orderNumber: string,
): string {
  return jwt.sign(
    { scope: GUEST_ORDER_TRACKING_AUDIENCE, orderId, orderNumber },
    getJwtSecret(),
    { expiresIn: "30d", audience: GUEST_ORDER_TRACKING_AUDIENCE },
  );
}

export function setGuestOrderTrackingCookie(
  res: Response,
  orderId: string,
  orderNumber: string,
): void {
  const isProduction = process.env["NODE_ENV"] === "production";
  const token = createGuestOrderTrackingToken(orderId, orderNumber);
  res.cookie(GUEST_ORDER_TRACKING_COOKIE, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: isProduction ? "none" : "lax",
    path: `/api/orders/guest/${encodeURIComponent(orderNumber)}`,
    maxAge: GUEST_ORDER_TRACKING_TTL_MS,
  });
}

export function verifyGuestOrderTrackingToken(
  token: string,
  orderNumber: string,
): { orderId: string } {
  const secret = getJwtSecret();
  let payload: JwtPayload | string;
  try {
    payload = jwt.verify(token, secret, {
      algorithms: ["HS256"],
      audience: GUEST_ORDER_TRACKING_AUDIENCE,
    });
  } catch {
    throw new UnauthorizedError("Guest order tracking access is invalid or expired.");
  }

  if (
    typeof payload === "string" ||
    payload["scope"] !== GUEST_ORDER_TRACKING_AUDIENCE ||
    payload["orderNumber"] !== orderNumber ||
    typeof payload["orderId"] !== "string"
  ) {
    throw new UnauthorizedError("Guest order tracking access is invalid or expired.");
  }

  return { orderId: payload["orderId"] };
}
