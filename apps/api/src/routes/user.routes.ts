import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import {
  addressSchema,
  emailOtpRequestSchema,
  emailOtpVerifySchema,
  phoneOtpRequestSchema,
  phoneOtpVerifySchema,
  updateProfileSchema,
} from "@dhanvantari/validation";
import {
  getAddresses,
  createAddress,
  updateAddress,
  deleteAddress,
  lookupPincode,
  updateProfile,
  sendProfilePhoneOtp,
  verifyProfilePhoneOtp,
  sendProfileEmailOtp,
  verifyProfileEmailOtp,
} from "../controllers/user.controller.js";

const router: ReturnType<typeof Router> = Router();

router.get("/pincode/:pincode", lookupPincode);

router.use(authenticate);

router.get("/addresses", getAddresses);
router.post("/addresses", validate(addressSchema), createAddress);
router.put("/addresses/:id", validate(addressSchema), updateAddress);
router.delete("/addresses/:id", deleteAddress);
router.post("/profile/phone/send", validate(phoneOtpRequestSchema), sendProfilePhoneOtp);
router.post("/profile/phone/verify", validate(phoneOtpVerifySchema), verifyProfilePhoneOtp);
router.post("/profile/email/send", validate(emailOtpRequestSchema), sendProfileEmailOtp);
router.post("/profile/email/verify", validate(emailOtpVerifySchema), verifyProfileEmailOtp);
router.patch("/profile", validate(updateProfileSchema), updateProfile);

export default router;
