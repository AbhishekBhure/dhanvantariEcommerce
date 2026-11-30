import assert from "node:assert/strict";
import { test } from "node:test";
import type { NextFunction, Request, Response } from "express";
import { linkGuestOrdersToAccount } from "./guestOrderLinking.js";
import { createGetMyOrdersHandler } from "../controllers/order.controller.js";

type TestOrder = {
  id: string;
  orderNumber: string;
  userId: string | null;
  addressPhone: string;
  status: "CONFIRMED";
  paymentStatus: "PENDING";
  paymentMethod: "COD";
  total: number;
  createdAt: Date;
  items: Array<{ productName: string; quantity: number; productImageUrl: null }>;
};

function createOrder(id: string, userId: string | null, addressPhone: string): TestOrder {
  return {
    id,
    orderNumber: id,
    userId,
    addressPhone,
    status: "CONFIRMED",
    paymentStatus: "PENDING",
    paymentMethod: "COD",
    total: 1250,
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    items: [{ productName: "Ayurvedic Oil", quantity: 1, productImageUrl: null }],
  };
}

test("verified registration links only matching unowned guest orders and My Orders returns them", async () => {
  const orders = [
    createOrder("GUEST-MATCH", null, "9876543210"),
    createOrder("GUEST-OTHER-PHONE", null, "9000000000"),
    createOrder("OTHER-ACCOUNT", "existing-account", "9876543210"),
    createOrder("EXISTING-ACCOUNT-ORDER", "new-account", "9876543210"),
  ];

  const orderLinker = {
    updateMany: async ({ where, data }: {
      where: { userId: null; addressPhone: string };
      data: { userId: string };
    }) => {
      let count = 0;
      for (const order of orders) {
        if (order.userId === where.userId && order.addressPhone === where.addressPhone) {
          order.userId = data.userId;
          count += 1;
        }
      }
      return { count };
    },
  };
  const linkedCount = await linkGuestOrdersToAccount(orderLinker, "new-account", "9876543210");

  assert.equal(linkedCount, 1);
  assert.equal(await linkGuestOrdersToAccount(orderLinker, "new-account", "9876543210"), 0);
  assert.equal(orders[0]?.userId, "new-account");
  assert.equal(orders[1]?.userId, null);
  assert.equal(orders[2]?.userId, "existing-account");

  let queriedUserId: string | undefined;
  const getMyOrders = createGetMyOrdersHandler(async (userId) => {
    queriedUserId = userId;
    return orders
      .filter((order) => order.userId === userId)
      .map(({ userId: _userId, addressPhone: _phone, ...order }) => order);
  });
  let payload: unknown;
  const response = {
    json(body: unknown) {
      payload = body;
      return this;
    },
  } as unknown as Response;

  await getMyOrders(
    { user: { userId: "new-account" } } as unknown as Request,
    response,
    ((error?: unknown) => {
      if (error) throw error;
    }) as NextFunction,
  );

  assert.equal(queriedUserId, "new-account");
  assert.deepEqual(
    (payload as { data: { orders: Array<{ orderNumber: string }> } }).data.orders.map(
      (order) => order.orderNumber,
    ),
    ["GUEST-MATCH", "EXISTING-ACCOUNT-ORDER"],
  );
});
