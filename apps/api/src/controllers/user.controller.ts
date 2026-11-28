import { Request, Response, NextFunction } from "express";
import prisma from "../lib/prisma.js";
import { AppError, BadRequestError, NotFoundError } from "../middleware/errorHandler.js";
import { getIndianPincodeOffices, type IndianPincodeOffice } from "../lib/indianPincode.js";
import logger from "../lib/logger.js";
import { AddressInput } from "@dhanvantari/validation";

async function validateIndianPincode(pincode: string, city: string, state: string): Promise<void> {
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
  const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");
  const normalizedCity = normalize(city);
  const normalizedState = normalize(state);
  const matches = offices.some((office) => {
    const locationNames = [office.Name, office.District, office.Block].filter(Boolean).map((value) => normalize(value!));
    const cityMatches = locationNames.some((name) => name === normalizedCity || name.includes(normalizedCity) || normalizedCity.includes(name));
    return cityMatches && normalize(office.State ?? "") === normalizedState;
  });
  if (!matches) throw new BadRequestError("City and state do not match this pincode");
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
    const office = offices.find((candidate) => candidate.State && (candidate.District || candidate.Block || candidate.Name));
    if (!office) throw new AppError("No city or state is available for this pincode", 502);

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
  next: NextFunction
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
  next: NextFunction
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
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const id = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"] ?? "";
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
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const id = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"] ?? "";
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
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { name, phone } = req.body as { name?: string; phone?: string | null };
    if (phone !== undefined) {
      const currentUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { phone: true },
      });
      if (phone !== currentUser?.phone) {
        throw new BadRequestError("The verified primary phone number cannot be changed here.");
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
