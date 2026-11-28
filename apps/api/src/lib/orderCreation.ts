import { nanoid } from "nanoid";
import prisma from "./prisma.js";
import { getShippingCharge } from "./shipping.js";
import { BadRequestError } from "../middleware/errorHandler.js";
import { OrderStatus } from "@dhanvantari/shared-types";

export type OrderAddress = {
  name: string;
  phone: string;
  line1: string;
  line2: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string;
};

export type OrderLine = {
  productId: string;
  variantId: string | null;
  productName: string;
  variantName: string | null;
  productImageUrl: string | null;
  sku: string | null;
  mrp: number;
  price: number;
  quantity: number;
};

type CreateOrderRecordInput = {
  userId: string | null;
  addressId: string | null;
  address: OrderAddress;
  lines: OrderLine[];
  subtotal: number;
  discount: number;
  couponDiscount: number;
  couponCode: string | null;
  couponId: string | null;
  notes: string | null;
  verificationId?: string;
  clearCartId?: string;
};

export async function createOrderRecord(input: CreateOrderRecordInput) {
  const shippingCharge = getShippingCharge(input.lines.length);
  const total = Math.max(0, input.subtotal - input.couponDiscount + shippingCharge);

  const order = await prisma.$transaction(async (tx) => {
    if (input.verificationId) {
      const consumed = await tx.phoneVerification.updateMany({
        where: {
          id: input.verificationId,
          userId: null,
          phone: input.address.phone,
          purpose: "CHECKOUT",
          verifiedAt: { not: null },
          consumedAt: null,
          expiresAt: { gt: new Date() },
        },
        data: { consumedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new BadRequestError("Verify your mobile number before placing this order.");
      }
    }

    for (const line of input.lines) {
      const stockUpdate = line.variantId
        ? await tx.productVariant.updateMany({
            where: {
              id: line.variantId,
              productId: line.productId,
              isAvailable: true,
              product: { is: { isPublished: true } },
              stock: { gte: line.quantity },
            },
            data: { stock: { decrement: line.quantity } },
          })
        : await tx.product.updateMany({
            where: {
              id: line.productId,
              isPublished: true,
              stock: { gte: line.quantity },
            },
            data: { stock: { decrement: line.quantity } },
          });
      if (stockUpdate.count !== 1) {
        throw new BadRequestError(`Insufficient stock for "${line.productName}".`);
      }

      await tx.inventoryLog.create({
        data: {
          productId: line.productId,
          variantId: line.variantId,
          delta: -line.quantity,
          reason: "ORDER_PLACED",
        },
      });
    }

    const newOrder = await tx.order.create({
      data: {
        orderNumber: `DHV-${Date.now()}-${nanoid(6).toUpperCase()}`,
        userId: input.userId,
        addressId: input.addressId,
        status: OrderStatus.PENDING_PAYMENT,
        paymentMethod: "COD",
        subtotal: input.subtotal,
        discount: input.discount,
        couponDiscount: input.couponDiscount,
        shippingCharge,
        total,
        couponCode: input.couponCode,
        notes: input.notes,
        addressName: input.address.name,
        addressPhone: input.address.phone,
        addressLine1: input.address.line1,
        addressLine2: input.address.line2,
        addressCity: input.address.city,
        addressState: input.address.state,
        addressPincode: input.address.pincode,
        addressCountry: input.address.country,
        items: {
          create: input.lines.map((line) => ({
            productId: line.productId,
            variantId: line.variantId,
            productName: line.productName,
            variantName: line.variantName,
            productImageUrl: line.productImageUrl,
            sku: line.sku,
            mrp: line.mrp,
            price: line.price,
            quantity: line.quantity,
            total: line.price * line.quantity,
          })),
        },
        statusHistory: {
          create: { status: OrderStatus.PENDING_PAYMENT, changedBy: "SYSTEM" },
        },
      },
    });

    await tx.payment.create({
      data: {
        orderId: newOrder.id,
        method: "COD",
        status: "PENDING",
        amount: total,
        currency: "INR",
      },
    });

    if (input.couponId && input.userId) {
      await tx.coupon.update({
        where: { id: input.couponId },
        data: { usageCount: { increment: 1 } },
      });
      await tx.couponRedemption.create({
        data: {
          couponId: input.couponId,
          userId: input.userId,
          orderId: newOrder.id,
        },
      });
    }

    if (input.clearCartId) {
      await tx.cartItem.deleteMany({ where: { cartId: input.clearCartId } });
    }

    return newOrder;
  });

  return { order, shippingCharge, total };
}
