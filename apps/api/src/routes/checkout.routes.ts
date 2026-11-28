import { Router } from "express";
import {
  guestCheckoutOtpVerifySchema,
  phoneOtpRequestSchema,
} from "@dhanvantari/validation";
import { sendCheckoutOtp, verifyCheckoutOtp } from "../controllers/checkoutOtp.controller.js";
import { validate } from "../middleware/validate.js";

const router: ReturnType<typeof Router> = Router();

router.post("/otp/send", validate(phoneOtpRequestSchema), sendCheckoutOtp);
router.post("/otp/verify", validate(guestCheckoutOtpVerifySchema), verifyCheckoutOtp);

export default router;
