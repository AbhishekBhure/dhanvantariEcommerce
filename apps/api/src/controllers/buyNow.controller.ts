import { Request, Response, NextFunction } from "express";
import prisma from "../lib/prisma.js";
import { createOrderRecord, type OrderAddress } from "../lib/orderCreation.js";
import { isOtpMatch } from "../lib/phoneOtpCrypto.js";
import { phoneOtpLimits } from "../lib/phoneOtp.js";
import { getShippingCharge } from "../lib/shipping.js";
import { BadRequestError, NotFoundError } from "../middleware/errorHandler.js";
import { OrderStatus } from "@dhanvantari/shared-types";
import type {
  BuyNowOrderInput,
  BuyNowQuoteInput,
  GuestOrderLookupInput,
} from "@dhanvantari/validation";
import { sendOrderConfirmationEmail } from "../lib/email.js";

async function getSelectedProduct(input: BuyNowQuoteInput) {
  const product = await prisma.product.findUnique({
    where: { id: input.productId },
    include: {
      variants: true,
      images: { where: { sortOrder: 0 }, take: 1 },
    },
  });
  if (!product || !product.isPublished) throw new NotFoundError("Product");

  const availableVariants = product.variants.filter((variant) => variant.isAvailable);
  if (product.variants.length > 0 && !input.variantId) {
    throw new BadRequestError("Choose an available product variant.");
  }
  const variant = input.variantId
    ? availableVariants.find((candidate) => candidate.id === input.variantId)
    : undefined;
  if (input.variantId && !variant) throw new NotFoundError("Product variant");

  const stock = variant?.stock ?? product.stock;
  if (stock < input.quantity) {
    throw new BadRequestError(`Only ${stock} units are available.`);
  }

  const price = Number(variant?.price ?? product.price);
  const mrp = Number(variant?.mrp ?? product.mrp);
  const subtotal = price * input.quantity;
  const discount = Math.max(0, (mrp - price) * input.quantity);
  const line = {
    productId: product.id,
    variantId: variant?.id ?? null,
    productName: product.name,
    variantName: variant?.name ?? null,
    productImageUrl: product.images[0]?.url ?? null,
    sku: variant?.sku ?? null,
    mrp,
    price,
    quantity: input.quantity,
  };
  return { product, variant, line, subtotal, discount };
}

export async function getBuyNowQuote(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = req.body as BuyNowQuoteInput;
    const { product, variant, line, subtotal, discount } =
      await getSelectedProduct(input);
    const shippingCharge = getShippingCharge(1);
    res.json({
      success: true,
      data: {
        item: {
          productId: product.id,
          slug: product.slug,
          name: product.name,
          imageUrl: line.productImageUrl,
          variantId: variant?.id ?? null,
          variantName: variant?.name ?? null,
          quantity: input.quantity,
          price: line.price,
          mrp: line.mrp,
        },
        subtotal,
        discount,
        shippingCharge,
        total: subtotal + shippingCharge,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function createBuyNowOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.user?.userId ?? null;
    const input = req.body as BuyNowOrderInput;

    let addressId: string | null = null;
    let address: OrderAddress;
    if (userId && input.addressId) {
      const savedAddress = await prisma.address.findFirst({
        where: { id: input.addressId, userId },
      });
      if (!savedAddress) throw new NotFoundError("Address");
      addressId = savedAddress.id;
      address = {
        name: savedAddress.name,
        phone: savedAddress.phone,
        line1: savedAddress.line1,
        line2: savedAddress.line2,
        city: savedAddress.city,
        state: savedAddress.state,
        pincode: savedAddress.pincode,
        country: savedAddress.country,
      };
    } else if (input.address) {
      address = {
        name: input.address.name,
        phone: input.address.phone,
        line1: input.address.line1,
        line2: input.address.line2 ?? null,
        city: input.address.city,
        state: input.address.state,
        pincode: input.address.pincode,
        country: input.address.country,
      };
    } else {
      throw new BadRequestError("A delivery address is required.");
    }

    if (!userId && !input.verificationId) {
      throw new BadRequestError("Verify your mobile number before placing this order.");
    }

    const { product, variant, line, subtotal, discount } =
      await getSelectedProduct(input);

    const { order, shippingCharge, total } = await createOrderRecord({
      userId,
      addressId,
      address,
      lines: [line],
      subtotal,
      discount,
      couponDiscount: 0,
      couponCode: null,
      couponId: null,
      notes: null,
      ...(userId ? {} : { verificationId: input.verificationId }),
    });

    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.CONFIRMED,
        statusHistory: {
          create: { status: OrderStatus.CONFIRMED, changedBy: "SYSTEM" },
        },
      },
    });

    if (userId) {
      const customer = await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      });
      if (customer?.email) {
        await sendOrderConfirmationEmail(customer.email, {
          orderNumber: order.orderNumber,
          orderId: order.id,
          customerName: address.name,
          items: [{
            productName: product.name,
            quantity: input.quantity,
            price: line.price,
            variantName: variant?.name,
          }],
          subtotal,
          couponDiscount: 0,
          shippingCharge,
          total,
          paymentMethod: "COD",
          addressName: address.name,
          addressLine1: address.line1,
          addressLine2: address.line2,
          addressCity: address.city,
          addressState: address.state,
          addressPincode: address.pincode,
        });
      }
    }

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        total,
        guest: !userId,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function lookupGuestOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { orderNumber, phone, verificationId } = req.body as GuestOrderLookupInput;
    const result = await prisma.$transaction(async (tx) => {
      const consumed = await tx.phoneVerification.updateMany({
        where: {
          id: verificationId,
          userId: null,
          phone,
          purpose: "CHECKOUT",
          verifiedAt: { not: null },
          consumedAt: null,
          expiresAt: { gt: new Date() },
          attempts: { lt: phoneOtpLimits.maxAttempts },
        },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) return null;

      const order = await tx.order.findFirst({
        where: { orderNumber, addressPhone: phone, userId: null },
        select: {
          orderNumber: true,
          status: true,
          paymentStatus: true,
          paymentMethod: true,
          total: true,
          createdAt: true,
          items: {
            select: { productName: true, variantName: true, quantity: true, total: true },
          },
        },
      });
      if (!order) return null;
      return {
        ...order,
        total: Number(order.total),
        items: order.items.map((item) => ({ ...item, total: Number(item.total) })),
      };
    });

    if (!result) throw new NotFoundError("Order");
    res.json({ success: true, data: { order: result } });
  } catch (error) {
    next(error);
  }
}
