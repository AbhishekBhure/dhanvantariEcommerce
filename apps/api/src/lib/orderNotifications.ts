import { UserRole } from "@dhanvantari/shared-types";
import type { AdminOrderEmailData } from "./email.js";
import { sendAdminOrderReceivedEmail } from "./email.js";
import logger from "./logger.js";
import {
  sendAdminOrderReceivedSms,
  sendAdminOrderReceivedWhatsApp,
} from "./phoneOtp.js";
import prisma from "./prisma.js";

const ADMIN_ORDER_SMS_PHONE = "9741371963";

type NotificationTask = {
  channel: "email" | "sms" | "whatsapp";
  promise: Promise<void>;
};

export function notifyAdminsOfOrder(order: AdminOrderEmailData): void {
  logger.info(
    {
      orderNumber: order.orderNumber,
      itemCount: order.items.length,
      paymentMethod: order.paymentMethod,
    },
    "Starting administrator notifications for new order",
  );
  void sendNotifications(order).catch((error: unknown) => {
    logger.error(
      {
        orderNumber: order.orderNumber,
        errorType: error instanceof Error ? error.name : "UnknownError",
        errorCode:
          typeof error === "object" && error !== null && "code" in error
            ? String(error.code)
            : undefined,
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
      },
      select: { email: true, phone: true, phoneVerified: true },
    });
    const emailRecipients = [...new Set(
      admins
        .map((admin) => admin.email?.trim())
        .filter((email): email is string => Boolean(email)),
    )];
    const whatsappRecipients = [...new Set(
      admins
        .filter((admin) => admin.phoneVerified)
        .map((admin) => admin.phone)
        .filter((phone): phone is string => Boolean(phone))
        .map((phone) => phone.replace(/\D/g, ""))
        .filter(Boolean),
    )];
    const adminsWithUnverifiedPhone = admins.filter(
      (admin) => Boolean(admin.phone) && !admin.phoneVerified,
    ).length;
    const adminsWithoutPhone = admins.filter((admin) => !admin.phone).length;
    logger.info(
      {
        orderNumber: order.orderNumber,
        activeAdminCount: admins.length,
        emailRecipientCount: emailRecipients.length,
        whatsappRecipientCount: whatsappRecipients.length,
        adminsWithUnverifiedPhone,
        adminsWithoutPhone,
      },
      "Resolved administrator recipients for new order",
    );

    if (emailRecipients.length === 0) {
      logger.warn(
        { orderNumber: order.orderNumber },
        "No active administrator email addresses are available for the new order notification",
      );
    }
    if (whatsappRecipients.length === 0) {
      logger.warn(
        { orderNumber: order.orderNumber },
        "No active administrators with verified phone numbers are available for the WhatsApp order notification",
      );
    }

    for (const recipient of emailRecipients) {
      tasks.push({
        channel: "email",
        promise: sendAdminOrderReceivedEmail(recipient, order),
      });
    }
    for (const recipient of whatsappRecipients) {
      tasks.push({
        channel: "whatsapp",
        promise: sendAdminOrderReceivedWhatsApp(recipient, {
          customerName: order.customerName,
          customerPhone: order.customerPhone,
          orderNumber: order.orderNumber,
          items: order.items,
          total: order.total,
        }),
      });
    }
  } catch (error) {
    logger.error(
      {
        orderNumber: order.orderNumber,
        errorType: error instanceof Error ? error.name : "UnknownError",
        errorCode:
          typeof error === "object" && error !== null && "code" in error
            ? String(error.code)
            : undefined,
      },
      "Could not load administrator contacts for the new order notification",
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
