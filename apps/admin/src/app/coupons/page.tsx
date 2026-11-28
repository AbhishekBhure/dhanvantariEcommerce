"use client";

import { FormEvent, useEffect, useState } from "react";
import AdminLayout from "@/components/AdminLayout";
import ListLoadingIndicator from "@/components/ListLoadingIndicator";
import { createCoupon, loadCoupons, setCouponActive } from "@/store/adminSlice";
import { useAppDispatch, useAppSelector } from "@/store/hooks";

const initial = { code: "", type: "PERCENTAGE" as "PERCENTAGE" | "FIXED", value: "", minimumOrder: "", maximumDiscount: "", validFrom: "", validUntil: "", usageLimit: "", perUserLimit: "", description: "" };
const money = (value: number | null) => value == null ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

export default function CouponsPage() {
  const dispatch = useAppDispatch();
  const { items: coupons, isLoading: couponsLoading, error: loadError } = useAppSelector((state) => state.admin.coupons);
  const [form, setForm] = useState(initial);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { void dispatch(loadCoupons()); }, [dispatch]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setMessage(""); setBusy(true);
    const result = await dispatch(createCoupon({ code: form.code.trim().toUpperCase(), type: form.type, value: Number(form.value), minimumOrder: form.minimumOrder ? Number(form.minimumOrder) : null, maximumDiscount: form.maximumDiscount ? Number(form.maximumDiscount) : null, description: form.description || null, isActive: true, validFrom: new Date(form.validFrom).toISOString(), validUntil: form.validUntil ? new Date(form.validUntil).toISOString() : null, usageLimit: form.usageLimit ? Number(form.usageLimit) : null, perUserLimit: form.perUserLimit ? Number(form.perUserLimit) : null, productRestrictions: [], categoryRestrictions: [] }));
    if (createCoupon.fulfilled.match(result)) { setForm(initial); setMessage("Coupon created."); } else setError(result.payload as string ?? "Could not create coupon.");
    setBusy(false);
  }

  return (
    <AdminLayout title="Coupons & Offers" subtitle="Promotion Management">
      <section className="border bg-white p-5">
        <h2 className="font-semibold">Create coupon</h2>
        <form onSubmit={submit} className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm">Code<input required minLength={3} maxLength={50} value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value.toUpperCase() })} className="mt-1 h-10 w-full border px-3" /></label>
          <label className="text-sm">Discount type<select value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value as typeof form.type })} className="mt-1 h-10 w-full border px-3"><option value="PERCENTAGE">Percentage</option><option value="FIXED">Fixed amount</option></select></label>
          <label className="text-sm">Value<input type="number" required min="0.01" step="0.01" value={form.value} onChange={(event) => setForm({ ...form, value: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label>
          <label className="text-sm">Minimum order<input type="number" min="0" value={form.minimumOrder} onChange={(event) => setForm({ ...form, minimumOrder: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label>
          <label className="text-sm">Maximum discount<input type="number" min="0.01" value={form.maximumDiscount} onChange={(event) => setForm({ ...form, maximumDiscount: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label>
          <label className="text-sm">Valid from<input type="datetime-local" required value={form.validFrom} onChange={(event) => setForm({ ...form, validFrom: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label>
          <label className="text-sm">Valid until<input type="datetime-local" value={form.validUntil} onChange={(event) => setForm({ ...form, validUntil: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label>
          <label className="text-sm">Usage limit<input type="number" min="1" value={form.usageLimit} onChange={(event) => setForm({ ...form, usageLimit: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label>
          <label className="sm:col-span-2 text-sm">Description<input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-1 h-10 w-full border px-3" /></label>
          <div className="flex items-end"><button disabled={busy} className="h-10 bg-emerald-700 px-5 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Creating..." : "Create coupon"}</button></div>
        </form>
        {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        {loadError && <p role="alert" className="mt-3 text-sm text-red-700">{loadError}</p>}
        {message && <p role="status" className="mt-3 text-sm text-emerald-700">{message}</p>}
      </section>
      <section className="mt-6 overflow-x-auto border bg-white">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
            <tr><th className="p-3">Code</th><th className="p-3">Offer</th><th className="p-3">Minimum</th><th className="p-3">Redemptions</th><th className="p-3">Validity</th><th className="p-3">Status</th><th className="p-3">Action</th></tr>
          </thead>
          <tbody className="divide-y">
            {couponsLoading && (
              <tr><td colSpan={7}><ListLoadingIndicator label={coupons.length ? "Refreshing coupons..." : "Loading coupons..."} compact={coupons.length > 0} /></td></tr>
            )}
            {coupons.map((coupon) => (
              <tr key={coupon.id}>
                <td className="p-3 font-mono font-bold">{coupon.code}</td>
                <td className="p-3">{coupon.type === "PERCENTAGE" ? `${coupon.value}%` : money(coupon.value)}</td>
                <td className="p-3">{money(coupon.minimumOrder)}</td>
                <td className="p-3">{coupon._count?.redemptions ?? 0}{coupon.usageLimit ? ` / ${coupon.usageLimit}` : ""}</td>
                <td className="p-3">{new Date(coupon.validFrom).toLocaleDateString("en-IN")}{coupon.validUntil ? ` – ${new Date(coupon.validUntil).toLocaleDateString("en-IN")}` : ""}</td>
                <td className="p-3">{coupon.isActive ? "Active" : "Inactive"}</td>
                <td className="p-3"><button type="button" onClick={() => void dispatch(setCouponActive({ id: coupon.id, isActive: !coupon.isActive }))} className="font-semibold text-emerald-700">{coupon.isActive ? "Deactivate" : "Activate"}</button></td>
              </tr>
            ))}
            {!couponsLoading && !loadError && !coupons.length && (
              <tr><td colSpan={7} className="py-12 text-center text-slate-500">No coupons have been created.</td></tr>
            )}
          </tbody>
        </table>
      </section>
    </AdminLayout>
  );
}
