"use client";

import { FormEvent, useEffect, useState } from "react";
import { BadgeCheck, ShieldCheck } from "lucide-react";
import AdminLayout from "@/components/AdminLayout";
import { api, ApiError } from "@/lib/api";

type AdminProfile = {
  id: string;
  email: string | null;
  emailVerified: boolean;
  name: string;
  phone: string | null;
  phoneVerified: boolean;
  role: string;
  createdAt: string;
};

const RESEND_COOLDOWN_SECONDS = 60;

function messageFrom(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

export default function AdminProfilePage() {
  const [profile, setProfile] = useState<AdminProfile | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [emailCode, setEmailCode] = useState("");
  const [phoneCode, setPhoneCode] = useState("");
  const [emailCodeSent, setEmailCodeSent] = useState(false);
  const [phoneCodeSent, setPhoneCodeSent] = useState(false);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [phoneCooldown, setPhoneCooldown] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingName, setSavingName] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [error, setError] = useState("");
  const [profileMessage, setProfileMessage] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailMessage, setEmailMessage] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [phoneMessage, setPhoneMessage] = useState("");

  useEffect(() => {
    let active = true;
    void api<{ data: { user: AdminProfile } }>("/auth/me")
      .then(({ data }) => {
        if (!active) return;
        setProfile(data.user);
        setName(data.user.name);
        setEmail(data.user.email ?? "");
        setPhone(data.user.phone ?? "");
      })
      .catch((requestError: unknown) => {
        if (active)
          setError(messageFrom(requestError, "Could not load your profile."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (emailCooldown === 0) return;
    const timer = window.setTimeout(
      () => setEmailCooldown((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [emailCooldown]);

  useEffect(() => {
    if (phoneCooldown === 0) return;
    const timer = window.setTimeout(
      () => setPhoneCooldown((seconds) => Math.max(0, seconds - 1)),
      1000,
    );
    return () => window.clearTimeout(timer);
  }, [phoneCooldown]);

  async function saveName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setProfileMessage("");
    setSavingName(true);
    try {
      const { data } = await api<{ data: { user: { name: string } } }>(
        "/users/profile",
        {
          method: "PATCH",
          body: JSON.stringify({ name: name.trim() }),
        },
      );
      setName(data.user.name);
      setProfile((current) =>
        current ? { ...current, name: data.user.name } : current,
      );
      setProfileMessage("Your name has been updated.");
    } catch (requestError) {
      setError(messageFrom(requestError, "Could not update your name."));
    } finally {
      setSavingName(false);
    }
  }

  async function sendPhoneCode() {
    setPhoneError("");
    setPhoneMessage("");
    setPhoneBusy(true);
    try {
      await api("/users/profile/phone/send", {
        method: "POST",
        body: JSON.stringify({ phone: phone.trim() }),
      });
      setPhoneCodeSent(true);
      setPhoneCooldown(RESEND_COOLDOWN_SECONDS);
      setPhoneMessage(`A 4-digit code was sent to ${phone.trim()}.`);
    } catch (requestError) {
      const errorMessage = messageFrom(
        requestError,
        "Could not send a phone verification code.",
      );
      setPhoneError(errorMessage);
      if (errorMessage.includes("Wait one minute"))
        setPhoneCooldown(RESEND_COOLDOWN_SECONDS);
    } finally {
      setPhoneBusy(false);
    }
  }

  async function verifyPhone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPhoneError("");
    setPhoneMessage("");
    setPhoneBusy(true);
    try {
      const { data } = await api<{ data: { user: AdminProfile } }>(
        "/users/profile/phone/verify",
        {
          method: "POST",
          body: JSON.stringify({ phone: phone.trim(), code: phoneCode }),
        },
      );
      setProfile(data.user);
      setPhone(data.user.phone ?? "");
      setPhoneCode("");
      setPhoneCodeSent(false);
      setPhoneMessage("Your phone number is verified and saved.");
    } catch (requestError) {
      setPhoneError(
        messageFrom(requestError, "Could not verify your phone number."),
      );
    } finally {
      setPhoneBusy(false);
    }
  }

  async function sendEmailCode() {
    setEmailError("");
    setEmailMessage("");
    setEmailBusy(true);
    try {
      const normalizedEmail = email.trim().toLowerCase();
      await api("/users/profile/email/send", {
        method: "POST",
        body: JSON.stringify({ email: normalizedEmail }),
      });
      setEmail(normalizedEmail);
      setEmailCodeSent(true);
      setEmailCooldown(RESEND_COOLDOWN_SECONDS);
      setEmailMessage(`A 4-digit code was sent to ${normalizedEmail}.`);
    } catch (requestError) {
      const errorMessage = messageFrom(
        requestError,
        "Could not send an email verification code.",
      );
      setEmailError(errorMessage);
      if (errorMessage.includes("Wait one minute"))
        setEmailCooldown(RESEND_COOLDOWN_SECONDS);
    } finally {
      setEmailBusy(false);
    }
  }

  async function verifyEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setEmailError("");
    setEmailMessage("");
    setEmailBusy(true);
    try {
      const { data } = await api<{ data: { user: AdminProfile } }>(
        "/users/profile/email/verify",
        {
          method: "POST",
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            code: emailCode,
          }),
        },
      );
      setProfile(data.user);
      setEmail(data.user.email ?? "");
      setEmailCode("");
      setEmailCodeSent(false);
      setEmailMessage("Your email address is verified and saved.");
    } catch (requestError) {
      setEmailError(
        messageFrom(requestError, "Could not verify your email address."),
      );
    } finally {
      setEmailBusy(false);
    }
  }

  if (loading) {
    return (
      <AdminLayout title="My profile" subtitle="Account settings">
        <p className="text-sm text-slate-600">Loading your profile...</p>
      </AdminLayout>
    );
  }

  if (!profile) {
    return (
      <AdminLayout title="My profile" subtitle="Account settings">
        <p role="alert" className="text-sm text-red-700">
          {error || "Could not load your profile."}
        </p>
      </AdminLayout>
    );
  }

  const emailAlreadyVerified =
    email.trim().toLowerCase() === profile.email?.toLowerCase() &&
    profile.emailVerified;
  const phoneAlreadyVerified =
    phone.trim() === profile.phone && profile.phoneVerified;

  return (
    <AdminLayout title="My profile" subtitle="Account settings">
      {error && (
        <p
          role="alert"
          className="mb-4 border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {error}
        </p>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          <section className="border bg-white p-5 sm:p-6">
            <h2 className="text-lg font-semibold">Personal details</h2>
            <p className="mt-1 text-sm text-slate-600">
              Update the name shown on your admin account.
            </p>
            <form
              onSubmit={(event) => void saveName(event)}
              className="mt-5 max-w-xl space-y-4"
            >
              <label className="block text-sm font-medium">
                Full name
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  autoComplete="name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  className="mt-1 h-10 w-full border px-3"
                />
              </label>
              <button
                disabled={savingName}
                className="h-10 bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
              >
                {savingName ? "Saving..." : "Save name"}
              </button>
              {profileMessage && (
                <p role="status" className="text-sm text-emerald-700">
                  {profileMessage}
                </p>
              )}
            </form>
          </section>

          <section className="border bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">Email address</h2>
                <p className="mt-1 text-sm text-slate-600">
                  Verify your current email or verify a replacement before it is
                  saved.
                </p>
              </div>
              <span
                className={`text-xs font-semibold ${profile.emailVerified ? "text-emerald-700" : "text-amber-700"}`}
              >
                {profile.emailVerified ? "Verified" : "Not verified"}
              </span>
            </div>
            <div className="mt-4 flex max-w-xl flex-col gap-3 sm:flex-row">
              <input
                type="email"
                required
                disabled={emailCodeSent}
                autoComplete="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
                className="h-10 min-w-0 flex-1 border px-3 text-sm disabled:bg-slate-50"
              />
              {!emailCodeSent && (
                <button
                  type="button"
                  disabled={emailBusy || emailAlreadyVerified}
                  onClick={() => void sendEmailCode()}
                  className="h-10 border border-emerald-700 px-4 text-sm font-semibold text-emerald-800 disabled:opacity-50"
                >
                  {emailBusy
                    ? "Sending..."
                    : profile.emailVerified
                      ? "Verify new email"
                      : "Send verification code"}
                </button>
              )}
            </div>
            {emailCodeSent && (
              <form
                onSubmit={(event) => void verifyEmail(event)}
                className="mt-4 max-w-xl space-y-3 border-t pt-4"
              >
                <label className="block text-sm font-medium">
                  Enter the 4-digit code sent to {email}
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    value={emailCode}
                    onChange={(event) =>
                      setEmailCode(
                        event.target.value.replace(/\D/g, "").slice(0, 4),
                      )
                    }
                    className="mt-1 h-10 w-full border px-3 tracking-[0.3em]"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    disabled={emailBusy}
                    className="h-10 bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {emailBusy ? "Verifying..." : "Confirm email"}
                  </button>
                  <button
                    type="button"
                    disabled={emailBusy || emailCooldown > 0}
                    onClick={() => void sendEmailCode()}
                    className="text-sm font-semibold text-emerald-800 disabled:opacity-50"
                  >
                    {emailCooldown > 0
                      ? `Resend in ${emailCooldown}s`
                      : "Resend code"}
                  </button>
                </div>
              </form>
            )}
            {emailMessage && (
              <p role="status" className="mt-3 text-sm text-emerald-700">
                {emailMessage}
              </p>
            )}
            {emailError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {emailError}
              </p>
            )}
          </section>

          <section className="border bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">Mobile number</h2>
                <p className="mt-1 text-sm text-slate-600">
                  A new number is saved only after its SMS code is confirmed.
                </p>
              </div>
              <span
                className={`text-xs font-semibold ${profile.phoneVerified ? "text-emerald-700" : "text-amber-700"}`}
              >
                {profile.phoneVerified ? "Verified" : "Not verified"}
              </span>
            </div>
            <div className="mt-4 flex max-w-xl flex-col gap-3 sm:flex-row">
              <input
                type="tel"
                inputMode="numeric"
                autoComplete="tel-national"
                pattern="[6-9][0-9]{9}"
                maxLength={10}
                disabled={phoneCodeSent}
                value={phone}
                onChange={(event) =>
                  setPhone(event.target.value.replace(/\D/g, "").slice(0, 10))
                }
                placeholder="10-digit mobile number"
                className="h-10 min-w-0 flex-1 border px-3 text-sm disabled:bg-slate-50"
              />
              {!phoneCodeSent && (
                <button
                  type="button"
                  disabled={phoneBusy || phoneAlreadyVerified}
                  onClick={() => void sendPhoneCode()}
                  className="h-10 border border-emerald-700 px-4 text-sm font-semibold text-emerald-800 disabled:opacity-50"
                >
                  {phoneBusy
                    ? "Sending..."
                    : profile.phoneVerified
                      ? "Verify new number"
                      : "Send verification code"}
                </button>
              )}
            </div>
            {phoneCodeSent && (
              <form
                onSubmit={(event) => void verifyPhone(event)}
                className="mt-4 max-w-xl space-y-3 border-t pt-4"
              >
                <label className="block text-sm font-medium">
                  Enter the 4-digit code sent to {phone}
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{4}"
                    maxLength={4}
                    value={phoneCode}
                    onChange={(event) =>
                      setPhoneCode(
                        event.target.value.replace(/\D/g, "").slice(0, 4),
                      )
                    }
                    className="mt-1 h-10 w-full border px-3 tracking-[0.3em]"
                  />
                </label>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    disabled={phoneBusy}
                    className="h-10 bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {phoneBusy ? "Verifying..." : "Confirm number"}
                  </button>
                  <button
                    type="button"
                    disabled={phoneBusy || phoneCooldown > 0}
                    onClick={() => void sendPhoneCode()}
                    className="text-sm font-semibold text-emerald-800 disabled:opacity-50"
                  >
                    {phoneCooldown > 0
                      ? `Resend in ${phoneCooldown}s`
                      : "Resend code"}
                  </button>
                </div>
              </form>
            )}
            {phoneMessage && (
              <p role="status" className="mt-3 text-sm text-emerald-700">
                {phoneMessage}
              </p>
            )}
            {phoneError && (
              <p role="alert" className="mt-3 text-sm text-red-700">
                {phoneError}
              </p>
            )}
          </section>
        </div>

        <aside className="h-fit border bg-white p-5">
          <ShieldCheck
            className="h-6 w-6 text-emerald-700"
            aria-hidden="true"
          />
          <h2 className="mt-3 font-semibold">Account verification</h2>
          <p className="mt-1 text-sm text-slate-600">
            Verified contact details help protect access and ensure important
            account messages reach you.
          </p>
          <dl className="mt-4 space-y-3 border-t pt-4 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt>Email</dt>
              <dd className="inline-flex items-center gap-1 font-medium">
                {profile.emailVerified ? (
                  <>
                    <BadgeCheck className="h-4 w-4 text-emerald-700" />
                    Verified
                  </>
                ) : (
                  "Pending"
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt>Mobile</dt>
              <dd className="inline-flex items-center gap-1 font-medium">
                {profile.phoneVerified ? (
                  <>
                    <BadgeCheck className="h-4 w-4 text-emerald-700" />
                    Verified
                  </>
                ) : (
                  "Pending"
                )}
              </dd>
            </div>
          </dl>
        </aside>
      </div>
    </AdminLayout>
  );
}
