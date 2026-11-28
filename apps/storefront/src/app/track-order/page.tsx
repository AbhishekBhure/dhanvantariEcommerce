"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import GuestPhoneVerification from "@/app/checkout/GuestPhoneVerification";
import { ApiError, api } from "@/lib/api";
import { formatPrice } from "@/lib/utils";

type GuestOrder = {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number;
  createdAt: string;
  items: Array<{
    productName: string;
    variantName: string | null;
    quantity: number;
    total: number;
  }>;
};

type GuestOrderResponse = { data: { order: GuestOrder } };

export default function TrackOrderPage() {
  const [orderNumber, setOrderNumber] = useState("");
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const initialOrderNumber = new URLSearchParams(window.location.search).get("orderNumber");
    if (initialOrderNumber) setOrderNumber(initialOrderNumber);
  }, []);

  async function loadOrder(phone: string, verificationId: string) {
    setError("");
    setIsLoading(true);
    try {
      const response = await api.post<GuestOrderResponse>("/orders/guest/lookup", {
        orderNumber: orderNumber.trim(),
        phone,
        verificationId,
      });
      setOrder(response.data.order);
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Could not load this order. Request a new code and try again.",
      );
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <main className="section-container min-h-screen max-w-2xl py-12 md:py-20">
      <h1 className="section-heading">Track a guest order</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        Enter your order number and verify the mobile number used at checkout.
      </p>
      {!order && (
        <div className="mt-8 border border-border p-5">
          <label htmlFor="guest-order-number" className="block text-sm font-medium">
            Order number
          </label>
          <input
            id="guest-order-number"
            value={orderNumber}
            onChange={(event) => {
              setOrderNumber(event.target.value);
              setError("");
            }}
            placeholder="DHV-..."
            className="mt-2 h-10 w-full border border-input px-3 text-sm"
          />
          {orderNumber.trim() && (
            <div className="mt-5">
              <GuestPhoneVerification
                onVerified={(phone, verificationId) => void loadOrder(phone, verificationId)}
              />
            </div>
          )}
          {isLoading && <p role="status" className="mt-4 text-sm text-muted-foreground">Verifying order access...</p>}
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        </div>
      )}
      {order && (
        <section className="mt-8 border border-border p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Order {order.orderNumber}</p>
              <p className="mt-1 text-sm text-muted-foreground">{new Date(order.createdAt).toLocaleDateString("en-IN")}</p>
            </div>
            <span className="border border-brand-200 bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800">
              {order.status.replaceAll("_", " ")}
            </span>
          </div>
          <div className="mt-5 divide-y border-y border-border">
            {order.items.map((item, index) => (
              <div key={`${item.productName}-${index}`} className="flex justify-between gap-4 py-3 text-sm">
                <span>{item.productName}{item.variantName ? ` · ${item.variantName}` : ""} × {item.quantity}</span>
                <span className="font-medium">{formatPrice(item.total)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex justify-between text-sm">
            <span>{order.paymentMethod} · {order.paymentStatus}</span>
            <strong>Total {formatPrice(order.total)}</strong>
          </div>
        </section>
      )}
      <Link href="/shop" className="mt-8 inline-flex text-sm font-semibold text-brand-700">
        Continue shopping
      </Link>
    </main>
  );
}
