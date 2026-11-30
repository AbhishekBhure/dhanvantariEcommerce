import { Router } from "express";
import { validate } from "../middleware/validate.js";
import { authenticate } from "../middleware/auth.js";
import { register, login, logout, getMe, verifyEmail, forgotPassword, resetPassword } from "../controllers/auth.controller.js";
import {
  resetPasswordWithOtp,
  sendPasswordResetOtp,
  sendRegistrationOtp as sendPhoneRegistrationOtp,
  verifyRegistrationOtp,
} from "../controllers/phoneOtp.controller.js";
import {
  resetPasswordWithEmailOtp,
  sendPasswordResetEmailOtp,
  sendAuthenticatedEmailVerificationOtp,
  verifyAuthenticatedEmailOtp,
} from "../controllers/emailOtp.controller.js";
import {
  registerSchema,
  loginSchema,
  verifyEmailSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  passwordResetOtpSchema,
  emailOtpRequestSchema,
  emailOtpVerifySchema,
  emailOtpCodeSchema,
  emailPasswordResetOtpSchema,
  phoneOtpRequestSchema,
  phoneOtpVerifySchema,
} from "@dhanvantari/validation";

const router: ReturnType<typeof Router> = Router();

router.post("/register", validate(registerSchema), register);
router.post("/login", validate(loginSchema), login);
// Registration email OTP is disabled; signup verification is sent to the required mobile number.
// router.post("/email-otp/register/send", validate(phoneOtpRequestSchema), sendRegistrationEmailOtp);
// router.post("/email-otp/register/verify", validate(emailOtpVerifySchema), verifyRegistrationEmailOtp);
router.post("/phone-otp/register/send", validate(phoneOtpRequestSchema), sendPhoneRegistrationOtp);
router.post("/phone-otp/register/verify", validate(phoneOtpVerifySchema), verifyRegistrationOtp);
router.post("/phone-otp/password/send", validate(phoneOtpRequestSchema), sendPasswordResetOtp);
router.post("/phone-otp/password/reset", validate(passwordResetOtpSchema), resetPasswordWithOtp);
router.post("/email-otp/password/send", validate(emailOtpRequestSchema), sendPasswordResetEmailOtp);
router.post("/email-otp/password/reset", validate(emailPasswordResetOtpSchema), resetPasswordWithEmailOtp);
router.post("/email-otp/verify/send", authenticate, sendAuthenticatedEmailVerificationOtp);
router.post("/email-otp/verify", authenticate, validate(emailOtpCodeSchema), verifyAuthenticatedEmailOtp);
router.post("/verify-email", validate(verifyEmailSchema), verifyEmail);
router.post("/forgot-password", validate(forgotPasswordSchema), forgotPassword);
router.post("/reset-password", validate(resetPasswordSchema), resetPassword);
router.post("/logout", logout);
router.get("/me", authenticate, getMe);

export default router;
