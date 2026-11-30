import { Router } from "express";
import { authenticate, optionalAuth } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  buyNowOrderSchema,
  buyNowQuoteSchema,
  createOrderSchema,
  guestOrderLookupSchema,
} from "@dhanvantari/validation";
import { createOrder, getMyOrders, getOrderById } from "../controllers/order.controller.js";
import {
  createBuyNowOrder,
  getTrackedGuestOrder,
  getBuyNowQuote,
  lookupGuestOrder,
} from "../controllers/buyNow.controller.js";

const router: ReturnType<typeof Router> = Router();

router.post("/buy-now/quote", validate(buyNowQuoteSchema), getBuyNowQuote);
router.post("/buy-now", optionalAuth, validate(buyNowOrderSchema), createBuyNowOrder);
router.post("/guest/lookup", validate(guestOrderLookupSchema), lookupGuestOrder);
router.get("/guest/:orderNumber", getTrackedGuestOrder);

router.use(authenticate);

router.post("/", validate(createOrderSchema), createOrder);
router.get("/", getMyOrders);
router.get("/:id", getOrderById);

export default router;
