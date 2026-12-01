import { Request, Response, NextFunction } from "express";
import prisma from "../lib/prisma.js";
import {
  AppError,
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "../middleware/errorHandler.js";
import {
  getIndianPincodeOffices,
  type IndianPincodeOffice,
} from "../lib/indianPincode.js";
import logger from "../lib/logger.js";
import { AddressInput } from "@dhanvantari/validation";
import { issueEmailOtp, emailOtpLimits } from "../lib/emailOtp.js";
import { issuePhoneOtp, phoneOtpLimits } from "../lib/phoneOtp.js";
import { isOtpMatch } from "../lib/phoneOtpCrypto.js";

async function validateIndianPincode(
  pincode: string,
  city: string,
  state: string,
): Promise<void> {
  let offices: IndianPincodeOffice[];
  try {
    offices = await getIndianPincodeOffices(pincode);
  } catch (error) {
    if (!(error instanceof AppError) || error.statusCode !== 502) throw error;
    logger.warn(
      { service: "postal-pincode-lookup" },
      "Postal lookup unavailable; accepting the provided city and state after pincode format validation",
    );
    return;
  }
  const normalize = (value: string) =>
    value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normalizedCity = normalize(city);
  const normalizedState = normalize(state);
  const matches = offices.some((office) => {
    const locationNames = [office.Name, office.District, office.Block]
      .filter(Boolean)
      .map((value) => normalize(value!));
    const cityMatches = locationNames.some(
      (name) =>
        name === normalizedCity ||
        name.includes(normalizedCity) ||
        normalizedCity.includes(name),
    );
    return cityMatches && normalize(office.State ?? "") === normalizedState;
  });
  if (!matches)
    throw new BadRequestError("City and state do not match this pincode");
}

// GET /api/users/pincode/:pincode
export async function lookupPincode(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const pincode = String(req.params["pincode"] ?? "");
    const offices = await getIndianPincodeOffices(pincode);
    const office = offices.find(
      (candidate) =>
        candidate.State &&
        (candidate.District || candidate.Block || candidate.Name),
    );
    if (!office)
      throw new AppError("No city or state is available for this pincode", 502);

    res.json({
      success: true,
      data: {
        city: office.District || office.Block || office.Name,
        state: office.State,
      },
    });
  } catch (err) {
    next(err);
  }
}

// GET /api/users/addresses
export async function getAddresses(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const addresses = await prisma.address.findMany({
      where: { userId: req.user!.userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    res.json({ success: true, data: { addresses } });
  } catch (err) {
    next(err);
  }
}

// POST /api/users/addresses
export async function createAddress(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const input = req.body as AddressInput;

    await validateIndianPincode(input.pincode, input.city, input.state);

    if (input.isDefault) {
      await prisma.address.updateMany({
        where: { userId },
        data: { isDefault: false },
      });
    }

    const address = await prisma.address.create({
      data: { userId, ...input },
    });

    res.status(201).json({ success: true, data: { address } });
  } catch (err) {
    next(err);
  }
}

// PUT /api/users/addresses/:id
export async function updateAddress(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const id = Array.isArray(req.params["id"])
      ? req.params["id"][0]
      : (req.params["id"] ?? "");
    const input = req.body as AddressInput;

    await validateIndianPincode(input.pincode, input.city, input.state);

    const existing = await prisma.address.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundError("Address");

    if (input.isDefault) {
      await prisma.address.updateMany({
        where: { userId, id: { not: id } },
        data: { isDefault: false },
      });
    }

    const address = await prisma.address.update({
      where: { id },
      data: input,
    });
    res.json({ success: true, data: { address } });
  } catch (err) {
    next(err);
  }
}

// DELETE /api/users/addresses/:id
export async function deleteAddress(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const id = Array.isArray(req.params["id"])
      ? req.params["id"][0]
      : (req.params["id"] ?? "");
    const existing = await prisma.address.findFirst({ where: { id, userId } });
    if (!existing) throw new NotFoundError("Address");

    await prisma.address.delete({ where: { id } });
    res.json({ success: true, message: "Address deleted" });
  } catch (err) {
    next(err);
  }
}

// PATCH /api/users/profile
export async function updateProfile(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { name, phone } = req.body as {
      name?: string;
      phone?: string | null;
    };
    if (phone !== undefined) {
      const currentUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { phone: true },
      });
      if (phone !== currentUser?.phone) {
        throw new BadRequestError(
          "The verified primary phone number cannot be changed here.",
        );
      }
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data: { name, phone },
      select: { id: true, name: true, email: true, phone: true, role: true },
    });

    res.json({ success: true, data: { user } });
  } catch (err) {
    next(err);
  }
}

export async function sendProfilePhoneOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { phone } = req.body as { phone: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, phone: true, phoneVerified: true },
    });
    if (!user) throw new NotFoundError("User");
    if (user.phone === phone && user.phoneVerified) {
      throw new BadRequestError("This phone number is already verified.");
    }

    const existing = await prisma.user.findUnique({
      where: { phone },
      select: { id: true },
    });
    if (existing && existing.id !== userId) {
      throw new ConflictError(
        "This phone number is already linked to another account.",
      );
    }

    await issuePhoneOtp(userId, phone, "REGISTRATION");
    res.json({
      success: true,
      message: `A verification code was sent to ${phone}.`,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyProfilePhoneOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { phone, code } = req.body as { phone: string; code: string };
    const verification = await prisma.phoneVerification.findFirst({
      where: {
        userId,
        phone,
        purpose: "REGISTRATION",
        expiresAt: { gt: new Date() },
        consumedAt: null,
        attempts: { lt: phoneOtpLimits.maxAttempts },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!verification || !isOtpMatch(code, verification.codeHash)) {
      if (verification) {
        await prisma.phoneVerification.updateMany({
          where: {
            id: verification.id,
            consumedAt: null,
            attempts: { lt: phoneOtpLimits.maxAttempts },
          },
          data: {
            attempts: { increment: 1 },
            ...(verification.attempts + 1 >= phoneOtpLimits.maxAttempts
              ? { consumedAt: new Date() }
              : {}),
          },
        });
      }
      throw new BadRequestError("The verification code is invalid or expired.");
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { phone },
        select: { id: true },
      });
      if (existing && existing.id !== userId) {
        throw new ConflictError(
          "This phone number is already linked to another account.",
        );
      }

      const consumed = await tx.phoneVerification.updateMany({
        where: {
          id: verification.id,
          userId,
          phone,
          purpose: "REGISTRATION",
          consumedAt: null,
          verifiedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: phoneOtpLimits.maxAttempts },
        },
        data: { verifiedAt: new Date(), consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestError(
          "The verification code is invalid or expired.",
        );
      }

      return tx.user.update({
        where: { id: userId },
        data: { phone, phoneVerified: true },
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          role: true,
          emailVerified: true,
          phoneVerified: true,
          createdAt: true,
        },
      });
    });
    res.json({ success: true, data: { user: updatedUser } });
  } catch (error) {
    next(error);
  }
}

export async function sendProfileEmailOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { email } = req.body as { email: string };
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, emailVerified: true },
    });
    if (!user) throw new NotFoundError("User");
    if (user.email === email && user.emailVerified) {
      throw new BadRequestError("This email address is already verified.");
    }

    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing && existing.id !== userId) {
      throw new ConflictError(
        "This email address is already linked to another account.",
      );
    }

    await issueEmailOtp(userId, email, user.name, null, "REGISTRATION");
    res.json({
      success: true,
      message: `A verification code was sent to ${email}.`,
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyProfileEmailOtp(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { email, code } = req.body as { email: string; code: string };
    const verification = await prisma.emailVerification.findFirst({
      where: {
        userId,
        email,
        purpose: "REGISTRATION",
        expiresAt: { gt: new Date() },
        consumedAt: null,
        attempts: { lt: emailOtpLimits.maxAttempts },
      },
      orderBy: { createdAt: "desc" },
    });
    if (!verification || !isOtpMatch(code, verification.codeHash)) {
      if (verification) {
        await prisma.emailVerification.updateMany({
          where: {
            id: verification.id,
            consumedAt: null,
            attempts: { lt: emailOtpLimits.maxAttempts },
          },
          data: {
            attempts: { increment: 1 },
            ...(verification.attempts + 1 >= emailOtpLimits.maxAttempts
              ? { consumedAt: new Date() }
              : {}),
          },
        });
      }
      throw new BadRequestError("The verification code is invalid or expired.");
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({
        where: { email },
        select: { id: true },
      });
      if (existing && existing.id !== userId) {
        throw new ConflictError(
          "This email address is already linked to another account.",
        );
      }

      const consumed = await tx.emailVerification.updateMany({
        where: {
          id: verification.id,
          userId,
          email,
          purpose: "REGISTRATION",
          consumedAt: null,
          verifiedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: emailOtpLimits.maxAttempts },
        },
        data: { verifiedAt: new Date(), consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestError(
          "The verification code is invalid or expired.",
        );
      }

      return tx.user.update({
        where: { id: userId },
        data: { email, emailVerified: true },
        select: {
          id: true,
          email: true,
          name: true,
          phone: true,
          role: true,
          emailVerified: true,
          phoneVerified: true,
          createdAt: true,
        },
      });
    });
    res.json({ success: true, data: { user: updatedUser } });
  } catch (error) {
    next(error);
  }
}
