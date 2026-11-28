import { Request, Response, NextFunction } from "express";
import prisma from "../lib/prisma.js";
import { issuePhoneOtp, phoneOtpLimits } from "../lib/phoneOtp.js";
import { isOtpMatch } from "../lib/phoneOtpCrypto.js";
import { BadRequestError } from "../middleware/errorHandler.js";

export async function sendCheckoutOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { phone } = req.body as { phone: string };
    const challengeId = await issuePhoneOtp(null, phone, "CHECKOUT");
    res.json({
      success: true,
      message: "A verification code has been sent.",
      data: { challengeId },
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyCheckoutOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { phone, code, challengeId } = req.body as {
      phone: string;
      code: string;
      challengeId: string;
    };
    const now = new Date();
    const verification = await prisma.phoneVerification.findFirst({
      where: {
        id: challengeId,
        userId: null,
        phone,
        purpose: "CHECKOUT",
        expiresAt: { gt: now },
        verifiedAt: null,
        consumedAt: null,
        attempts: { lt: phoneOtpLimits.maxAttempts },
      },
    });

    if (!verification || !isOtpMatch(code, verification.codeHash)) {
      if (verification) {
        const attempts = verification.attempts + 1;
        await prisma.phoneVerification.updateMany({
          where: {
            id: verification.id,
            verifiedAt: null,
            consumedAt: null,
            attempts: { lt: phoneOtpLimits.maxAttempts },
          },
          data: {
            attempts: { increment: 1 },
            ...(attempts >= phoneOtpLimits.maxAttempts
              ? { consumedAt: now }
              : {}),
          },
        });
      }
      throw new BadRequestError("The verification code is invalid or expired.");
    }

    const verified = await prisma.phoneVerification.updateMany({
      where: {
        id: verification.id,
        userId: null,
        purpose: "CHECKOUT",
        expiresAt: { gt: now },
        verifiedAt: null,
        consumedAt: null,
        attempts: { lt: phoneOtpLimits.maxAttempts },
      },
      data: { verifiedAt: now },
    });
    if (verified.count !== 1) {
      throw new BadRequestError("The verification code is invalid or expired.");
    }

    res.json({
      success: true,
      message: "Phone number verified.",
      data: { verificationId: verification.id, phone },
    });
  } catch (error) {
    next(error);
  }
}
