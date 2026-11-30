"use client";

import { FormEvent, useEffect, useState } from "react";
import { BadgeCheck } from "lucide-react";
import type { UserPublic } from "@dhanvantari/shared-types";
import { api, ApiError } from "@/lib/api";
import { setUser } from "@/store/authSlice";
import { useAppDispatch } from "@/store/hooks";
import { Button } from "@/components/ui/button";

const RESEND_COOLDOWN_SECONDS = 60;

type EmailStatusResponse = { data: { user: { emailVerified: boolean } } };

export default function ProfileEditor({ user }: { user: UserPublic }) {
  const dispatch = useAppDispatch();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [emailVerified, setEmailVerified] = useState<boolean | null>(user.emailVerified ?? null);
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailCode, setEmailCode] = useState("");
  const [resendSeconds, setResendSeconds] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [emailVerificationError, setEmailVerificationError] = useState("");
  const [emailVerificationMessage, setEmailVerificationMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [emailVerificationLoading, setEmailVerificationLoading] = useState(false);

  useEffect(() => {
    if (emailVerified !== null || !user.email) return;
    let isActive = true;
    void api.get<EmailStatusResponse>("/auth/me")
      .then((response) => {
        if (isActive) setEmailVerified(response.data.user.emailVerified);
      })
      .catch((requestError) => {
        if (isActive) {
          setEmailVerificationError(
            requestError instanceof ApiError
              ? requestError.message
              : "Could not load email verification status.",
          );
        }
      });
    return () => {
      isActive = false;
    };
  }, [emailVerified, user.email]);

  useEffect(() => {
    if (resendSeconds === 0) return;
    const timer = window.setTimeout(() => {
      setResendSeconds((seconds) => Math.max(0, seconds - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [resendSeconds]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setLoading(true);
    try {
      const response = await api.patch<{ data: { user: UserPublic } }>("/users/profile", {
        name: name.trim(),
        phone: phone || null,
      });
      dispatch(setUser({ ...user, ...response.data.user }));
      setMessage("Profile updated.");
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Could not update your profile.",
      );
    } finally {
      setLoading(false);
    }
  }

  async function sendEmailVerificationCode() {
    setEmailVerificationError("");
    setEmailVerificationMessage("");
    setEmailVerificationLoading(true);
    try {
      await api.post("/auth/email-otp/verify/send", {});
      setEmailOtpSent(true);
      setResendSeconds(RESEND_COOLDOWN_SECONDS);
      setEmailVerificationMessage(`A 4-digit verification code was sent to ${user.email}.`);
    } catch (requestError) {
      const message = requestError instanceof ApiError
        ? requestError.message
        : "Could not send an email verification code.";
      setEmailVerificationError(message);
      if (message.includes("Wait one minute")) setResendSeconds(RESEND_COOLDOWN_SECONDS);
    } finally {
      setEmailVerificationLoading(false);
    }
  }

  async function verifyEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailVerificationError("");
    setEmailVerificationMessage("");
    setEmailVerificationLoading(true);
    try {
      await api.post("/auth/email-otp/verify", { code: emailCode });
      setEmailVerified(true);
      setEmailOtpSent(false);
      setEmailCode("");
      setEmailVerificationMessage("Your email address is verified.");
      dispatch(setUser({ ...user, emailVerified: true }));
    } catch (requestError) {
      setEmailVerificationError(
        requestError instanceof ApiError
          ? requestError.message
          : "Could not verify your email address.",
      );
    } finally {
      setEmailVerificationLoading(false);
    }
  }

  return (
    <section className="mt-8 border border-border p-6">
      <h2 className="font-display text-2xl font-bold">Profile details</h2>
      <div className="mt-2">
        {user.email ? (
          <p className="text-sm text-muted-foreground">{user.email}</p>
        ) : (
          <p className="text-sm text-muted-foreground">No email address is associated with this account.</p>
        )}
        {user.email && emailVerified === true && (
          <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-brand-700">
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            Verified email
          </p>
        )}
        {user.email && emailVerified === false && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
            <div>
              <p className="text-sm font-semibold text-amber-900">Email not verified</p>
              <p className="mt-1 text-xs text-amber-800">
                Verify your email to confirm it belongs to you.
              </p>
            </div>
            {!emailOtpSent && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void sendEmailVerificationCode()}
                isLoading={emailVerificationLoading}
              >
                Verify email
              </Button>
            )}
          </div>
        )}
        {user.email && emailVerified === null && (
          <p role="status" className="mt-2 text-xs text-muted-foreground">
            Checking email verification status...
          </p>
        )}
        {user.email && emailOtpSent && !emailVerified && (
          <form onSubmit={verifyEmail} className="mt-4 space-y-3 rounded-lg border border-border p-4">
            <label htmlFor="account-email-otp" className="block text-sm font-medium">
              Enter the 4-digit code sent to {user.email}
            </label>
            <input
              id="account-email-otp"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{4}"
              maxLength={4}
              value={emailCode}
              onChange={(event) => setEmailCode(event.target.value.replace(/\D/g, "").slice(0, 4))}
              className="h-10 w-full border border-input px-3 text-sm tracking-[0.3em]"
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" isLoading={emailVerificationLoading}>
                Confirm email
              </Button>
              <button
                type="button"
                onClick={() => void sendEmailVerificationCode()}
                disabled={emailVerificationLoading || resendSeconds > 0}
                className="text-sm font-semibold text-brand-700 disabled:opacity-50"
              >
                {resendSeconds > 0
                  ? `Resend code in 00:${String(resendSeconds).padStart(2, "0")}`
                  : "Resend code"}
              </button>
            </div>
          </form>
        )}
        {emailVerificationMessage && (
          <p role="status" className="mt-2 text-sm text-brand-700">{emailVerificationMessage}</p>
        )}
        {emailVerificationError && (
          <p role="alert" className="mt-2 text-sm text-destructive">{emailVerificationError}</p>
        )}
      </div>

      <form onSubmit={save} className="mt-5 grid gap-4 sm:grid-cols-2">
        <label className="text-sm font-medium">
          Full name
          <input
            required
            minLength={2}
            maxLength={100}
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 h-10 w-full border border-input px-3 text-sm"
          />
        </label>
        <label className="text-sm font-medium">
          Verified mobile number
          <input
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            value={phone}
            disabled
            className="mt-1 h-10 w-full border border-input bg-muted px-3 text-sm disabled:cursor-not-allowed"
          />
          <span className="mt-1 block text-xs font-normal text-muted-foreground">
            Contact support to update your primary number.
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-4 sm:col-span-2">
          <Button type="submit" isLoading={loading}>Save profile</Button>
          {message && <span role="status" className="text-sm text-brand-700">{message}</span>}
          {error && <span role="alert" className="text-sm text-destructive">{error}</span>}
        </div>
      </form>
    </section>
  );
}
