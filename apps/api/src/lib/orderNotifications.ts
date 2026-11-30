import { UserRole } from "@dhanvantari/shared-types";
import type { AdminOrderEmailData } from "./email.js";
import { sendAdminOrderReceivedEmail } from "./email.js";
import logger from "./logger.js";
import { sendAdminOrderReceivedSms } from "./phoneOtp.js";
import prisma from "./prisma.js";

const ADMIN_ORDER_SMS_PHONE = "9741371963";

type NotificationTask = {
  channel: "email" | "sms";
  promise: Promise<void>;
};

export function notifyAdminsOfOrder(order: AdminOrderEmailData): void {
  void sendNotifications(order).catch((error: unknown) => {
    logger.error(
      {
        orderNumber: order.orderNumber,
        errorType: error instanceof Error ? error.name : "UnknownError",
      },
      "Order was placed but administrator notifications could not be completed",
    );
  });
}

async function sendNotifications(order: AdminOrderEmailData): Promise<void> {
  const tasks: NotificationTask[] = [{
    channel: "sms",
    promise: sendAdminOrderReceivedSms(ADMIN_ORDER_SMS_PHONE, {
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      orderNumber: order.orderNumber,
      itemCount: order.items.reduce((count, item) => count + item.quantity, 0),
      total: order.total,
    }),
  }];

  try {
    const admins = await prisma.user.findMany({
      where: {
        role: { in: [UserRole.ADMIN, UserRole.SUPER_ADMIN] },
        isActive: true,
        email: { not: null },
      },
      select: { email: true },
    });
    const recipients = [...new Set(
      admins
        .map((admin) => admin.email?.trim())
        .filter((email): email is string => Boolean(email)),
    )];

    if (recipients.length === 0) {
      logger.warn(
        { orderNumber: order.orderNumber },
        "No active administrator email addresses are available for the new order notification",
      );
    }

    for (const recipient of recipients) {
      tasks.push({
        channel: "email",
        promise: sendAdminOrderReceivedEmail(recipient, order),
      });
    }
  } catch (error) {
    logger.error(
      {
        orderNumber: order.orderNumber,
        errorType: error instanceof Error ? error.name : "UnknownError",
      },
      "Could not load administrator email addresses for the new order notification",
    );
  }

  const results = await Promise.allSettled(tasks.map((task) => task.promise));
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      logger.error(
        {
          orderNumber: order.orderNumber,
          channel: tasks[index]?.channel,
          errorType: result.reason instanceof Error ? result.reason.name : "UnknownError",
        },
        "Order was placed but an administrator notification could not be sent",
      );
    }
  });
}
