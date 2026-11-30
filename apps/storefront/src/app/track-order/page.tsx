"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  BadgeCheck,
  Check,
  CircleCheck,
  CircleX,
  ClipboardList,
  MapPin,
  Package,
  PackageCheck,
  RotateCcw,
  Truck,
  type LucideIcon,
} from "lucide-react";
import GuestPhoneVerification from "@/app/checkout/GuestPhoneVerification";
import { ApiError, api } from "@/lib/api";
import { getRecentGuestOrderNumbers, rememberGuestOrderNumber } from "@/lib/guestOrderStorage";
import { formatPrice } from "@/lib/utils";

type GuestOrder = {
  orderNumber: string;
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  total: number;
  createdAt: string;
  updatedAt: string;
  items: Array<{
    productName: string;
    variantName: string | null;
    quantity: number;
    total: number;
  }>;
  statusHistory: Array<{ status: string; createdAt: string }>;
};

type GuestOrderResponse = { data: { order: GuestOrder } };

const ORDER_STEPS: Array<{
  status: string;
  title: string;
  description: string;
  icon: LucideIcon;
}> = [
  { status: "PENDING_PAYMENT", title: "Order received", description: "We have received your order.", icon: ClipboardList },
  { status: "CONFIRMED", title: "Confirmed", description: "Your order is confirmed.", icon: BadgeCheck },
  { status: "PROCESSING", title: "Being prepared", description: "We are preparing your items.", icon: Package },
  { status: "PACKED", title: "Packed", description: "Your package is ready to dispatch.", icon: PackageCheck },
  { status: "SHIPPED", title: "Shipped", description: "Your order has been handed to the carrier.", icon: Truck },
  { status: "OUT_FOR_DELIVERY", title: "Out for delivery", description: "Your package is on its way to you.", icon: MapPin },
  { status: "DELIVERED", title: "Delivered", description: "Your order has been delivered. Thank you.", icon: CircleCheck },
];

const TERMINAL_STATUSES: Record<string, { title: string; description: string; icon: LucideIcon }> = {
  PAYMENT_FAILED: { title: "Payment issue", description: "Please contact us if you need help with this order.", icon: CircleX },
  CANCELLED: { title: "Order cancelled", description: "This order will not be delivered.", icon: CircleX },
  RETURN_REQUESTED: { title: "Return requested", description: "Your return request is being reviewed.", icon: RotateCcw },
  RETURNED: { title: "Order returned", description: "The returned order has been received.", icon: RotateCcw },
  REFUNDED: { title: "Refund completed", description: "The refund for this order has been processed.", icon: CircleCheck },
};

function getLatestStatusUpdate(history: GuestOrder["statusHistory"], status: string) {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    if (history[index]?.status === status) return history[index];
  }
  return undefined;
}

async function fetchTrackedOrder(orderNumber: string): Promise<GuestOrder> {
  const response = await api.get<GuestOrderResponse>(
    `/orders/guest/${encodeURIComponent(orderNumber)}`,
    { cache: "no-store" },
  );
  return response.data.order;
}

export default function TrackOrderPage() {
  const [orderNumber, setOrderNumber] = useState("");
  const [order, setOrder] = useState<GuestOrder | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [needsOtp, setNeedsOtp] = useState(false);
  const [recentOrderNumbers, setRecentOrderNumbers] = useState<string[]>([]);
  const [error, setError] = useState("");
  const refreshInFlight = useRef(false);
  const trackedOrderNumberRef = useRef<string | null>(null);
  trackedOrderNumberRef.current = order?.orderNumber ?? null;

  const checkSavedAccess = useCallback(async (candidateOrderNumber: string) => {
    const normalizedOrderNumber = candidateOrderNumber.trim();
    if (!normalizedOrderNumber) return;

    setOrderNumber(normalizedOrderNumber);
    setNeedsOtp(false);
    setError("");
    setIsLoading(true);
    try {
      const trackedOrder = await fetchTrackedOrder(normalizedOrderNumber);
      setOrder(trackedOrder);
      rememberGuestOrderNumber(trackedOrder.orderNumber);
      setRecentOrderNumbers(getRecentGuestOrderNumbers());
      const params = new URLSearchParams(window.location.search);
      params.set("orderNumber", trackedOrder.orderNumber);
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}?${params.toString()}`,
      );
    } catch (requestError) {
      if (requestError instanceof ApiError && requestError.status === 401) {
        setNeedsOtp(true);
      } else {
        setError(
          requestError instanceof ApiError
            ? requestError.message
            : "Could not load this order. Try again.",
        );
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setRecentOrderNumbers(getRecentGuestOrderNumbers());
    const initialOrderNumber = new URLSearchParams(window.location.search).get("orderNumber");
    if (!initialOrderNumber) return;

    void checkSavedAccess(initialOrderNumber);
  }, [checkSavedAccess]);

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
      setOrderNumber(response.data.order.orderNumber);
      setNeedsOtp(false);
      rememberGuestOrderNumber(response.data.order.orderNumber);
      setRecentOrderNumbers(getRecentGuestOrderNumbers());
      const params = new URLSearchParams(window.location.search);
      params.set("orderNumber", response.data.order.orderNumber);
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}?${params.toString()}`,
      );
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

  const refreshTrackedOrder = useCallback(async (requestedOrderNumber: string, showLoading: boolean) => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    if (showLoading) {
      setError("");
      setIsRefreshing(true);
    }

    try {
      const latestOrder = await fetchTrackedOrder(requestedOrderNumber);
      if (trackedOrderNumberRef.current === requestedOrderNumber) {
        setOrder(latestOrder);
        setError("");
      }
    } catch (requestError) {
      if (trackedOrderNumberRef.current !== requestedOrderNumber) return;
      if (requestError instanceof ApiError && requestError.status === 401) {
        setOrder(null);
        setNeedsOtp(true);
        setError("Tracking access expired. Verify your phone number again to continue.");
      } else {
        setError(
          requestError instanceof ApiError
            ? `Could not refresh order status: ${requestError.message}`
            : "Could not refresh order status. We will try again automatically.",
        );
      }
    } finally {
      refreshInFlight.current = false;
      if (showLoading) setIsRefreshing(false);
    }
  }, []);

  const trackedOrderNumber = order?.orderNumber;
  useEffect(() => {
    if (!trackedOrderNumber) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshTrackedOrder(trackedOrderNumber, false);
      }
    };
    const timer = window.setInterval(refreshIfVisible, 15_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [refreshTrackedOrder, trackedOrderNumber]);

  const activeTimelineIndex = order
    ? ORDER_STEPS.findIndex((step) => step.status === order.status)
    : -1;
  const historyProgressIndex = order?.statusHistory.reduce(
    (highestIndex, entry) =>
      Math.max(highestIndex, ORDER_STEPS.findIndex((step) => step.status === entry.status)),
    -1,
  ) ?? -1;
  const progressIndex = activeTimelineIndex >= 0 ? activeTimelineIndex : historyProgressIndex;
  const terminalStatus = order ? TERMINAL_STATUSES[order.status] : undefined;
  const TerminalStatusIcon = terminalStatus?.icon;
  const terminalUpdate = order && terminalStatus
    ? getLatestStatusUpdate(order.statusHistory, order.status)
    : undefined;

  return (
    <main className="section-container min-h-screen max-w-2xl py-12 md:py-20">
      <h1 className="section-heading">Track a guest order</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
        Enter your order number. Saved access works for 30 days on this device; otherwise, verify your phone once.
      </p>
      {!order && isLoading && (
        <p role="status" className="mt-8 border border-border p-5 text-sm text-muted-foreground">
          Checking saved tracking access...
        </p>
      )}
      {!order && !isLoading && (
        <div className="mt-8 border border-border p-5">
          {recentOrderNumbers.length > 0 && (
            <div className="mb-6">
              <h2 className="text-sm font-semibold">Recent guest orders</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {recentOrderNumbers.map((recentOrderNumber) => (
                  <button
                    key={recentOrderNumber}
                    type="button"
                    onClick={() => void checkSavedAccess(recentOrderNumber)}
                    className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800 hover:bg-brand-100"
                  >
                    {recentOrderNumber}
                  </button>
                ))}
              </div>
            </div>
          )}
          <label htmlFor="guest-order-number" className="block text-sm font-medium">
            Order number
          </label>
          <input
            id="guest-order-number"
            value={orderNumber}
            onChange={(event) => {
              setOrderNumber(event.target.value);
              setNeedsOtp(false);
              setError("");
            }}
            placeholder="DHV-..."
            className="mt-2 h-10 w-full border border-input px-3 text-sm"
          />
          <button
            type="button"
            onClick={() => void checkSavedAccess(orderNumber)}
            disabled={!orderNumber.trim() || isLoading}
            className="mt-3 h-10 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Check saved access
          </button>
          {needsOtp && orderNumber.trim() && (
            <div className="mt-5">
              <p className="mb-3 text-sm text-muted-foreground">
                Verify the phone number used for this order to remember this device for 30 days.
              </p>
              <GuestPhoneVerification
                onVerified={(phone, verificationId) => void loadOrder(phone, verificationId)}
              />
            </div>
          )}
          {error && <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>}
        </div>
      )}
      {order && (
        <section className="mt-8 rounded-2xl border border-border bg-card p-5 shadow-sm sm:p-7">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">Order details</p>
              <p className="mt-1 font-semibold">{order.orderNumber}</p>
              <p className="mt-1 text-sm text-muted-foreground">{new Date(order.createdAt).toLocaleDateString("en-IN")}</p>
            </div>
            <span className="rounded-full border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800">
              {order.status.replaceAll("_", " ")}
            </span>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <span>Last updated {new Date(order.updatedAt).toLocaleString("en-IN")}</span>
            <button
              type="button"
              onClick={() => void refreshTrackedOrder(order.orderNumber, true)}
              disabled={isRefreshing}
              className="inline-flex items-center gap-1.5 font-semibold text-brand-700 disabled:opacity-50"
            >
              <RotateCcw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} aria-hidden="true" />
              {isRefreshing ? "Refreshing..." : "Refresh status"}
            </button>
          </div>
          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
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
          <div className="mt-8 border-t border-border pt-6">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl font-bold">Your order journey</h2>
                  <p className="mt-1 text-sm text-muted-foreground">We’ll keep this timeline up to date.</p>
                </div>
                <span className="text-xs text-muted-foreground">Auto-checks every 15 seconds</span>
              </div>
              <ol className="mt-6">
                {ORDER_STEPS.map((step, index) => {
                  const isCurrent = !terminalStatus && activeTimelineIndex === index;
                  const isComplete = terminalStatus ? index <= progressIndex : index < progressIndex;
                  const Icon = step.icon;
                  const update = getLatestStatusUpdate(order.statusHistory, step.status);
                  return (
                    <li
                      key={step.status}
                      className="relative grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 pb-7 last:pb-0 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]"
                    >
                      {index < ORDER_STEPS.length - 1 && (
                        <span
                          className={`absolute bottom-0 left-5 top-10 w-0.5 ${
                            index < progressIndex ? "bg-brand-500" : "bg-border"
                          }`}
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border ${
                          isComplete
                            ? "border-brand-600 bg-brand-600 text-white"
                            : isCurrent
                              ? "border-brand-600 bg-brand-50 text-brand-700 ring-4 ring-brand-100"
                              : "border-border bg-background text-muted-foreground"
                        }`}
                      >
                        {isComplete
                          ? <Check className="h-5 w-5" aria-hidden="true" />
                          : <Icon className="h-5 w-5" aria-hidden="true" />}
                      </span>
                      <div className="min-w-0 pt-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h3 className={`text-sm font-semibold ${isCurrent ? "text-brand-800" : ""}`}>
                            {step.title}
                          </h3>
                          {isCurrent && (
                            <span className="rounded-full bg-brand-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-brand-800">
                              Current
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{step.description}</p>
                      </div>
                      {update && (
                        <time
                          dateTime={update.createdAt}
                          className="col-start-2 mt-1 text-xs text-muted-foreground sm:col-start-3 sm:row-start-1 sm:mt-1 sm:text-right"
                        >
                          {new Date(update.createdAt).toLocaleString("en-IN")}
                        </time>
                      )}
                    </li>
                  );
                })}
                {terminalStatus && TerminalStatusIcon && (
                  <li className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 pt-6 sm:grid-cols-[2.5rem_minmax(0,1fr)_auto]">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full border border-amber-300 bg-amber-50 text-amber-700">
                      <TerminalStatusIcon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="pt-0.5">
                      <h3 className="text-sm font-semibold">{terminalStatus.title}</h3>
                      <p className="mt-1 text-sm text-muted-foreground">{terminalStatus.description}</p>
                    </div>
                    {terminalUpdate && (
                      <time
                        dateTime={terminalUpdate.createdAt}
                        className="col-start-2 mt-1 text-xs text-muted-foreground sm:col-start-3 sm:row-start-1 sm:mt-1 sm:text-right"
                      >
                        {new Date(terminalUpdate.createdAt).toLocaleString("en-IN")}
                      </time>
                    )}
                  </li>
                )}
              </ol>
          </div>
          <button
            type="button"
            onClick={() => {
              setOrder(null);
              setOrderNumber("");
              setNeedsOtp(false);
              setError("");
              window.history.replaceState(window.history.state, "", window.location.pathname);
            }}
            className="mt-6 text-sm font-semibold text-brand-700 hover:underline"
          >
            Track another order
          </button>
        </section>
      )}
      <Link href="/shop" className="mt-8 inline-flex text-sm font-semibold text-brand-700">
        Continue shopping
      </Link>
    </main>
  );
}
