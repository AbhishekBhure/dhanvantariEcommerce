import { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import prisma from "../lib/prisma.js";
import { createOrderRecord, type OrderAddress } from "../lib/orderCreation.js";
import { isOtpMatch } from "../lib/phoneOtpCrypto.js";
import { phoneOtpLimits, sendOrderConfirmationSms } from "../lib/phoneOtp.js";
import logger from "../lib/logger.js";
import {
  GUEST_ORDER_TRACKING_COOKIE,
  setGuestOrderTrackingCookie,
  verifyGuestOrderTrackingToken,
} from "../lib/guestOrderTracking.js";
import { getShippingCharge } from "../lib/shipping.js";
import { BadRequestError, NotFoundError, UnauthorizedError } from "../middleware/errorHandler.js";
import { OrderStatus } from "@dhanvantari/shared-types";
import type {
  BuyNowOrderInput,
  BuyNowQuoteInput,
  GuestOrderLookupInput,
} from "@dhanvantari/validation";
import { sendOrderConfirmationEmail } from "../lib/email.js";
import { notifyAdminsOfOrder } from "../lib/orderNotifications.js";

const guestOrderSelect = {
  id: true,
  orderNumber: true,
  status: true,
  paymentStatus: true,
  paymentMethod: true,
  total: true,
  createdAt: true,
  updatedAt: true,
  items: {
    select: { productName: true, variantName: true, quantity: true, total: true },
  },
  statusHistory: {
    select: { status: true, createdAt: true },
    orderBy: { createdAt: "asc" },
  },
} satisfies Prisma.OrderSelect;

type GuestOrderRecord = Prisma.OrderGetPayload<{ select: typeof guestOrderSelect }>;

function serializeGuestOrder(order: GuestOrderRecord) {
  return {
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    paymentMethod: order.paymentMethod,
    total: Number(order.total),
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    items: order.items.map((item) => ({ ...item, total: Number(item.total) })),
    statusHistory: order.statusHistory,
  };
}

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
  return { product, variant, line, subtotal, discount, stock };
}

export async function getBuyNowQuote(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const input = req.body as BuyNowQuoteInput;
    const { product, variant, line, subtotal, discount, stock } =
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
          availableStock: stock,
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

    const customer = userId
      ? await prisma.user.findUnique({
        where: { id: userId },
        select: { email: true },
      })
      : null;

    notifyAdminsOfOrder({
      orderNumber: order.orderNumber,
      orderId: order.id,
      orderStatus: OrderStatus.CONFIRMED,
      paymentStatus: order.paymentStatus,
      placedAt: order.createdAt,
      couponCode: null,
      customerNotes: null,
      customerName: address.name,
      customerPhone: address.phone,
      customerEmail: customer?.email ?? null,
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
      addressCountry: address.country,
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

    if (!userId) {
      setGuestOrderTrackingCookie(res, order.id, order.orderNumber);
      try {
        await sendOrderConfirmationSms(address.phone, {
          customerName: address.name,
          orderNumber: order.orderNumber,
          total,
        });
      } catch (notificationError) {
        logger.error(
          {
            orderNumber: order.orderNumber,
            errorType: notificationError instanceof Error ? notificationError.name : "UnknownError",
          },
          "Guest order was placed but confirmation SMS could not be sent",
        );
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
        select: guestOrderSelect,
      });
      if (!order) return null;
      return order;
    });

    if (!result) throw new NotFoundError("Order");
    setGuestOrderTrackingCookie(res, result.id, result.orderNumber);
    res.json({ success: true, data: { order: serializeGuestOrder(result) } });
  } catch (error) {
    next(error);
  }
}

export async function getTrackedGuestOrder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.set("Cache-Control", "private, no-store, max-age=0");
    res.set("Vary", "Cookie");
    const orderNumber = Array.isArray(req.params["orderNumber"])
      ? req.params["orderNumber"][0] ?? ""
      : req.params["orderNumber"] ?? "";
    const token = req.cookies?.[GUEST_ORDER_TRACKING_COOKIE];
    if (typeof token !== "string") {
      throw new UnauthorizedError("Verify your phone number to access this guest order.");
    }

    const { orderId } = verifyGuestOrderTrackingToken(token, orderNumber);
    const order = await prisma.order.findFirst({
      where: { id: orderId, orderNumber, userId: null },
      select: guestOrderSelect,
    });
    if (!order) throw new NotFoundError("Order");

    res.json({ success: true, data: { order: serializeGuestOrder(order) } });
  } catch (error) {
    next(error);
  }
}
