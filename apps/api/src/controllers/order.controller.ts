import { Request, Response, NextFunction } from "express";
import prisma from "../lib/prisma.js";
import {
  BadRequestError,
  NotFoundError,
} from "../middleware/errorHandler.js";
import { CreateOrderInput } from "@dhanvantari/validation";
import { OrderStatus } from "@dhanvantari/shared-types";
import { sendOrderConfirmationEmail } from "../lib/email.js";
import { createOrderRecord } from "../lib/orderCreation.js";
import { notifyAdminsOfOrder } from "../lib/orderNotifications.js";

async function calculateCouponDiscount(
  couponCode: string | null | undefined,
  subtotal: number,
  userId: string
): Promise<{ discount: number; couponId: string | null }> {
  if (!couponCode) return { discount: 0, couponId: null };

  const coupon = await prisma.coupon.findUnique({
    where: { code: couponCode.toUpperCase() },
  });
  if (!coupon || !coupon.isActive) return { discount: 0, couponId: null };

  const now = new Date();
  if (coupon.validFrom > now || (coupon.validUntil && coupon.validUntil < now)) {
    return { discount: 0, couponId: null };
  }
  if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
    return { discount: 0, couponId: null };
  }
  if (coupon.minimumOrder && subtotal < Number(coupon.minimumOrder)) {
    return { discount: 0, couponId: null };
  }

  // Check per-user limit
  if (coupon.perUserLimit !== null) {
    const userUsage = await prisma.couponRedemption.count({
      where: { couponId: coupon.id, userId },
    });
    if (userUsage >= coupon.perUserLimit) return { discount: 0, couponId: null };
  }

  let discount = 0;
  if (coupon.type === "PERCENTAGE") {
    discount = (subtotal * Number(coupon.value)) / 100;
    if (coupon.maximumDiscount) {
      discount = Math.min(discount, Number(coupon.maximumDiscount));
    }
  } else {
    discount = Math.min(Number(coupon.value), subtotal);
  }

  return { discount: Math.round(discount * 100) / 100, couponId: coupon.id };
}

// POST /api/orders
export async function createOrder(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.user!.userId;
    const { addressId, couponCode, notes } = req.body as CreateOrderInput;

    // Get address and verify ownership
    const address = await prisma.address.findFirst({
      where: { id: addressId, userId },
    });
    if (!address) throw new NotFoundError("Address");

    // Get cart with items
    const cart = await prisma.cart.findFirst({
      where: { userId },
      include: {
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                slug: true,
                price: true,
                mrp: true,
                stock: true,
                isPublished: true,
                images: { where: { sortOrder: 0 }, take: 1 },
              },
            },
            variant: true,
          },
        },
      },
    });

    if (!cart || cart.items.length === 0) {
      throw new BadRequestError("Your cart is empty");
    }

    // Validate all items
    for (const item of cart.items) {
      if (!item.product.isPublished) {
        throw new BadRequestError(`"${item.product.name}" is no longer available`);
      }
      const stock = item.variant?.stock ?? item.product.stock;
      if (stock < item.quantity) {
        throw new BadRequestError(
          `Insufficient stock for "${item.product.name}". Available: ${stock}`
        );
      }
    }

    // Calculate totals (server-side — never trust client)
    let subtotal = 0;
    for (const item of cart.items) {
      const price = Number(item.variant?.price ?? item.product.price);
      subtotal += price * item.quantity;
    }

    const { discount: couponDiscount, couponId } = await calculateCouponDiscount(
      couponCode,
      subtotal,
      userId
    );

    const lines = cart.items.map((item) => ({
      productId: item.productId,
      variantId: item.variantId ?? null,
      productName: item.product.name,
      variantName: item.variant?.name ?? null,
      productImageUrl: item.product.images[0]?.url ?? null,
      sku: item.variant?.sku ?? null,
      mrp: Number(item.variant?.mrp ?? item.product.mrp),
      price: Number(item.variant?.price ?? item.product.price),
      quantity: item.quantity,
    }));
    const { order, shippingCharge, total } = await createOrderRecord({
      userId,
      addressId,
      address,
      lines,
      subtotal,
      discount: 0,
      couponDiscount,
      couponCode: couponCode ?? null,
      couponId,
      notes: notes ?? null,
      clearCartId: cart.id,
    });

    /*
    // Temporarily paused while checkout supports COD only.
    if (paymentMethod === "RAZORPAY") {
      const razorpay = new Razorpay({
        key_id: process.env["RAZORPAY_KEY_ID"] ?? "",
        key_secret: process.env["RAZORPAY_KEY_SECRET"] ?? "",
      });
      const razorpayOrder = await razorpay.orders.create({
        amount: Math.round(total * 100),
        currency: "INR",
        receipt: order.orderNumber,
      });
      await prisma.payment.update({
        where: { orderId: order.id },
        data: { gatewayOrderId: razorpayOrder.id },
      });
      res.status(201).json({
        success: true,
        message: "Order created",
        data: {
          orderId: order.id,
          orderNumber: order.orderNumber,
          razorpayOrderId: razorpayOrder.id,
          amount: Math.round(total * 100),
          currency: "INR",
          keyId: process.env["RAZORPAY_KEY_ID"],
        },
      });
      return;
    }
    */

    // COD order
    await prisma.order.update({
      where: { id: order.id },
      data: {
        status: OrderStatus.CONFIRMED,
        statusHistory: {
          create: { status: OrderStatus.CONFIRMED, changedBy: "SYSTEM" },
        },
      },
    });

    const customer = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    notifyAdminsOfOrder({
      orderNumber: order.orderNumber,
      orderId: order.id,
      orderStatus: OrderStatus.CONFIRMED,
      paymentStatus: order.paymentStatus,
      placedAt: order.createdAt,
      couponCode: couponId ? couponCode?.toUpperCase() ?? null : null,
      customerNotes: notes ?? null,
      customerName: address.name,
      customerPhone: address.phone,
      customerEmail: customer?.email ?? null,
      items: cart.items.map((item) => ({
        productName: item.product.name,
        quantity: item.quantity,
        price: Number(item.variant?.price ?? item.product.price),
        variantName: item.variant?.name,
      })),
      subtotal,
      couponDiscount,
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
        items: cart.items.map((item) => ({ productName: item.product.name, quantity: item.quantity, price: Number(item.variant?.price ?? item.product.price), variantName: item.variant?.name })),
        subtotal,
        couponDiscount,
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

    res.status(201).json({
      success: true,
      message: "Order placed successfully",
      data: {
        orderId: order.id,
        orderNumber: order.orderNumber,
        total,
      },
    });
  } catch (err) {
    next(err);
  }
}

type MyOrderRecord = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number | { toString(): string };
  createdAt: Date;
  items: Array<{ productName: string; quantity: number; productImageUrl: string | null }>;
};

async function findOrdersForUser(userId: string): Promise<MyOrderRecord[]> {
  return prisma.order.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      orderNumber: true,
      status: true,
      paymentStatus: true,
      paymentMethod: true,
      total: true,
      createdAt: true,
      items: {
        select: {
          productName: true,
          quantity: true,
          productImageUrl: true,
        },
        take: 1,
      },
    },
  });
}

export function createGetMyOrdersHandler(
  readOrders: (userId: string) => Promise<MyOrderRecord[]> = findOrdersForUser,
) {
  return async function getMyOrders(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
    try {
      const orders = await readOrders(req.user!.userId);

      res.json({
        success: true,
        data: {
          orders: orders.map((o) => ({ ...o, total: Number(o.total) })),
        },
      });
    } catch (err) {
      next(err);
    }
  };
}

// GET /api/orders
export const getMyOrders = createGetMyOrdersHandler();

// GET /api/orders/:id
export async function getOrderById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = Array.isArray(req.params["id"]) ? req.params["id"][0] : req.params["id"] ?? "";
    const order = await prisma.order.findFirst({
      where: { id, userId: req.user!.userId },
      include: {
        items: true,
        payment: { select: { method: true, status: true, gatewayPaymentId: true } },
        shipment: true,
        statusHistory: { orderBy: { createdAt: "asc" } },
      },
    });

    if (!order) throw new NotFoundError("Order");

    res.json({
      success: true,
      data: {
        order: {
          ...order,
          subtotal: Number(order.subtotal),
          discount: Number(order.discount),
          couponDiscount: Number(order.couponDiscount),
          shippingCharge: Number(order.shippingCharge),
          total: Number(order.total),
          items: order.items.map((i) => ({
            ...i,
            mrp: Number(i.mrp),
            price: Number(i.price),
            total: Number(i.total),
          })),
        },
      },
    });
  } catch (err) {
    next(err);
  }
}
