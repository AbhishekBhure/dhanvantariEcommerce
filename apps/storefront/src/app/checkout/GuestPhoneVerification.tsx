"use client";

import { useEffect, useState } from "react";
import { ApiError, api } from "@/lib/api";
import { PhoneField } from "@/components/ui/phone-field";

type Props = {
  onVerified: (phone: string, verificationId: string) => void;
};

type SendOtpResponse = { data: { challengeId: string } };
type VerifyOtpResponse = { data: { phone: string; verificationId: string } };

export default function GuestPhoneVerification({ onVerified }: Props) {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (resendSeconds === 0) return;
    const timer = window.setTimeout(
      () => setResendSeconds((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  async function sendCode() {
    setError("");
    setMessage("");
    setIsSending(true);
    try {
      const response = await api.post<SendOtpResponse>("/checkout/otp/send", { phone });
      setChallengeId(response.data.challengeId);
      setCode("");
      setResendSeconds(60);
      setMessage("A 4-digit verification code was sent to your mobile.");
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : "Could not send the verification code.");
    } finally {
      setIsSending(false);
    }
  }

  async function verifyCode() {
    setError("");
    setIsVerifying(true);
    try {
      const response = await api.post<VerifyOtpResponse>("/checkout/otp/verify", {
        phone,
        code,
        challengeId,
      });
      onVerified(response.data.phone, response.data.verificationId);
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : "Could not verify this mobile number.");
    } finally {
      setIsVerifying(false);
    }
  }

  const validPhone = /^[6-9]\d{9}$/.test(phone);

  return (
    <div className="mt-5 max-w-xl border border-border p-5">
      <label htmlFor="guest-checkout-phone" className="mb-1 block text-sm font-medium">
        Mobile number
      </label>
      <PhoneField
        id="guest-checkout-phone"
        value={phone}
        onChange={(value) => {
          setPhone(value);
          setChallengeId("");
          setCode("");
          setMessage("");
          setError("");
        }}
        error={error}
      />
      {!challengeId ? (
        <button
          type="button"
          onClick={() => void sendCode()}
          disabled={!validPhone || isSending}
          className="mt-4 h-10 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {isSending ? "Sending code..." : "Send verification code"}
        </button>
      ) : (
        <>
          <label htmlFor="guest-checkout-code" className="mt-4 block text-sm font-medium">
            4-digit verification code
          </label>
          <input
            id="guest-checkout-code"
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]{4}"
            maxLength={4}
            value={code}
            onChange={(event) => {
              setCode(event.target.value.replace(/\D/g, "").slice(0, 4));
              setError("");
            }}
            className="mt-1 h-10 w-full max-w-xs rounded-lg border border-input px-3 text-sm tracking-[0.3em]"
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void verifyCode()}
              disabled={code.length !== 4 || isVerifying}
              className="h-10 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {isVerifying ? "Verifying..." : "Verify mobile"}
            </button>
            <button
              type="button"
              onClick={() => void sendCode()}
              disabled={resendSeconds > 0 || isSending}
              className="text-sm font-semibold text-brand-700 disabled:text-muted-foreground"
            >
              {resendSeconds > 0 ? `Resend in ${resendSeconds}s` : "Resend code"}
            </button>
          </div>
        </>
      )}
      {message && <p role="status" className="mt-3 text-sm text-brand-700">{message}</p>}
    </div>
  );
}
