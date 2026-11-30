"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Check, LocateFixed, LoaderCircle, MapPin, Minus, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import type { Address } from "@dhanvantari/shared-types";
import { api, ApiError } from "@/lib/api";
import { formatPrice } from "@/lib/utils";
import { rememberGuestOrderNumber } from "@/lib/guestOrderStorage";
import { Button } from "@/components/ui/button";
import { PhoneField } from "@/components/ui/phone-field";
import GuestPhoneVerification from "./GuestPhoneVerification";

type CartSummary = {
  items: unknown[];
  subtotal: number;
  discount: number;
  shippingCharge: number;
  total: number;
};
type CartResponse = { data: { cart: CartSummary } };
type BuyNowQuoteResponse = {
  data: {
    item: {
      productId: string;
      slug: string;
      name: string;
      imageUrl: string | null;
      variantId: string | null;
      variantName: string | null;
      quantity: number;
      availableStock: number;
      price: number;
      mrp: number;
    };
    subtotal: number;
    discount: number;
    shippingCharge: number;
    total: number;
  };
};
type AddressesResponse = { data: { addresses: Address[] } };
type OrderResponse = {
  data: {
    orderId: string;
    orderNumber: string;
    total: number;
  };
};
type CouponResult = { data: { coupon: { id: string; code: string; type: "PERCENTAGE" | "FIXED"; value: number; minimumOrder: number | null; maximumDiscount: number | null; description: string | null } } };

/*
type RazorpaySuccessResponse = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = { open: () => void };
type RazorpayOptions = {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  prefill?: { name?: string; email?: string; contact?: string };
  notes?: { orderNumber?: string };
  theme?: { color: string };
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: { ondismiss?: () => void };
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}
*/

type AddressForm = {
  label: "HOME" | "WORK" | "OTHER";
  name: string;
  phone: string;
  line1: string;
  line2: string;
  city: string;
  state: string;
  pincode: string;
};

const emptyAddress: AddressForm = {
  label: "HOME",
  name: "",
  phone: "",
  line1: "",
  line2: "",
  city: "",
  state: "",
  pincode: "",
};

function sessionHeaders(): HeadersInit {
  const sessionId = window.localStorage
    .getItem("dhanvantari-session-id")
    ?.trim();
  return sessionId ? { "x-session-id": sessionId } : {};
}

/*
function loadRazorpayCheckout(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("Payment is only available in the browser."));
  if (window.Razorpay) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existingScript) {
      existingScript.addEventListener("load", () => resolve(), { once: true });
      existingScript.addEventListener("error", () => reject(new Error("Could not load Razorpay Checkout.")), { once: true });
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load Razorpay Checkout."));
    document.body.appendChild(script);
  });
}
*/

export default function CheckoutPage() {
  const router = useRouter();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [addressForm, setAddressForm] = useState(emptyAddress);
  const [cart, setCart] = useState<CartSummary | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const paymentMethod = "COD" as const;
  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isPincodeChecking, setIsPincodeChecking] = useState(false);
  const [isPincodeValid, setIsPincodeValid] = useState(false);
  const [isPincodeLookupUnavailable, setIsPincodeLookupUnavailable] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [coupon, setCoupon] = useState<CouponResult["data"]["coupon"] | null>(null);
  const [couponError, setCouponError] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [isBuyNow, setIsBuyNow] = useState(false);
  const [buyNowItem, setBuyNowItem] = useState<BuyNowQuoteResponse["data"]["item"] | null>(null);
  const [isUpdatingBuyNowQuantity, setIsUpdatingBuyNowQuantity] = useState(false);
  const [isGuest, setIsGuest] = useState(false);
  const [verifiedPhone, setVerifiedPhone] = useState("");
  const [verificationId, setVerificationId] = useState("");
  const [guestAddressReady, setGuestAddressReady] = useState(false);

  function setFieldError(field: string, message: string) {
    setFieldErrors((current) => ({ ...current, [field]: message }));
  }

  function clearFieldError(field: string) {
    setFieldErrors((current) => {
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  useEffect(() => {
    async function loadCheckout() {
      try {
        const params = new URLSearchParams(window.location.search);
        if (params.get("mode") === "buy-now") {
          setIsBuyNow(true);
          const productId = params.get("productId") ?? "";
          const variantId = params.get("variantId") || null;
          const quantity = Number(params.get("quantity") ?? "1");
          if (!productId || !Number.isInteger(quantity) || quantity < 1 || quantity > 10) {
            throw new Error("This Buy Now checkout link is invalid. Return to the product and try again.");
          }
          const quoteResponse = await api.post<BuyNowQuoteResponse>(
            "/orders/buy-now/quote",
            { productId, variantId, quantity },
          );
          const quote = quoteResponse.data;
          setBuyNowItem(quote.item);
          setCart({
            items: [quote.item],
            subtotal: quote.subtotal,
            discount: quote.discount,
            shippingCharge: quote.shippingCharge,
            total: quote.total,
          });
          try {
            const addressResponse = await api.get<AddressesResponse>("/users/addresses");
            setAddresses(addressResponse.data.addresses);
            setSelectedAddressId(addressResponse.data.addresses[0]?.id ?? "");
            if (!addressResponse.data.addresses.length) setShowAddressForm(true);
          } catch (addressError) {
            if (!(addressError instanceof ApiError) || addressError.status !== 401) {
              throw addressError;
            }
            setIsGuest(true);
            setShowAddressForm(false);
          }
          return;
        }

        const [addressResponse, cartResponse] = await Promise.all([
          api.get<AddressesResponse>("/users/addresses"),
          api.get<CartResponse>("/cart", { headers: sessionHeaders() }),
        ]);
        setAddresses(addressResponse.data.addresses);
        setSelectedAddressId(addressResponse.data.addresses[0]?.id ?? "");
        setCart(cartResponse.data.cart);
        if (!addressResponse.data.addresses.length) setShowAddressForm(true);
      } catch (requestError) {
        if (requestError instanceof ApiError && requestError.status === 401) {
          router.replace("/login?next=%2Fcheckout");
          return;
        }
        setError(
          requestError instanceof ApiError
            ? requestError.message
            : requestError instanceof Error
              ? requestError.message
            : "Could not load checkout.",
        );
      } finally {
        setIsLoading(false);
      }
    }
    void loadCheckout();
  }, [router]);

  function updateAddress(field: keyof AddressForm, value: string) {
    setAddressForm((current) => ({ ...current, [field]: value }));
    clearFieldError(field);
    if (field === "pincode") {
      setIsPincodeValid(false);
      setIsPincodeLookupUnavailable(false);
      setAddressForm((current) => ({ ...current, city: "", state: "" }));
    }
  }

  function onGuestPhoneVerified(phone: string, id: string) {
    setVerifiedPhone(phone);
    setVerificationId(id);
    setAddressForm((current) => ({ ...current, phone }));
    setShowAddressForm(true);
    setGuestAddressReady(false);
    setError("");
  }

  async function changeBuyNowQuantity(delta: number) {
    if (!buyNowItem || isUpdatingBuyNowQuantity) return;
    const nextQuantity = buyNowItem.quantity + delta;
    if (nextQuantity < 1 || nextQuantity > Math.min(10, buyNowItem.availableStock)) return;

    setIsUpdatingBuyNowQuantity(true);
    setError("");
    try {
      const response = await api.post<BuyNowQuoteResponse>(
        "/orders/buy-now/quote",
        {
          productId: buyNowItem.productId,
          variantId: buyNowItem.variantId,
          quantity: nextQuantity,
        },
      );
      const quote = response.data;
      setBuyNowItem(quote.item);
      setCart({
        items: [quote.item],
        subtotal: quote.subtotal,
        discount: quote.discount,
        shippingCharge: quote.shippingCharge,
        total: quote.total,
      });

      const params = new URLSearchParams(window.location.search);
      params.set("quantity", String(nextQuantity));
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}?${params.toString()}`,
      );
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Could not update the product quantity.",
      );
    } finally {
      setIsUpdatingBuyNowQuantity(false);
    }
  }

  useEffect(() => {
    if (!showAddressForm || addressForm.pincode.length !== 6) return;
    const timer = window.setTimeout(() => void lookupPincode(addressForm.pincode), 350);
    return () => window.clearTimeout(timer);
  }, [addressForm.pincode, showAddressForm]);

  async function lookupPincode(pincode: string): Promise<boolean> {
    if (!/^\d{6}$/.test(pincode)) {
      setIsPincodeValid(false);
      if (pincode.length > 0) setFieldError("pincode", "Enter a valid 6-digit pincode.");
      return false;
    }
    setIsPincodeChecking(true);
    try {
      const response = await api.get<{ data: { city: string; state: string } }>(
        `/users/pincode/${pincode}`,
      );
      setAddressForm((current) => ({
        ...current,
        city: response.data.city,
        state: response.data.state,
      }));
      setIsPincodeValid(true);
      setIsPincodeLookupUnavailable(false);
      clearFieldError("pincode");
      return true;
    } catch (error) {
      setIsPincodeValid(false);
      if (error instanceof ApiError && error.status === 502) {
        setIsPincodeLookupUnavailable(true);
        clearFieldError("pincode");
        return false;
      }
      setFieldError(
        "pincode",
        error instanceof ApiError
          ? error.message
          : "Could not verify this pincode. Please try again.",
      );
      return false;
    } finally {
      setIsPincodeChecking(false);
    }
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError("Location is not supported by this browser.");
      return;
    }
    setIsLocating(true);
    setError("");
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const response = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${coords.latitude}&lon=${coords.longitude}&addressdetails=1`,
          );
          if (!response.ok) throw new Error("Could not identify this location.");
          const data = (await response.json()) as {
            display_name?: string;
            address?: Record<string, string>;
          };
          const location = data.address ?? {};
          const line = [location.house_number, location.road, location.neighbourhood]
            .filter(Boolean)
            .join(", ");
          setAddressForm((current) => ({
            ...current,
            line1: line || data.display_name?.split(",").slice(0, 2).join(", ") || current.line1,
            city: location.city || location.town || location.village || current.city,
            state: location.state || current.state,
            pincode: location.postcode || current.pincode,
          }));
          setIsPincodeValid(false);
          setError("Location found. Review the address and wait for pincode verification.");
        } catch (locationError) {
          setError(locationError instanceof Error ? locationError.message : "Could not identify this location.");
        } finally {
          setIsLocating(false);
        }
      },
      () => {
        setError("Location permission was denied. You can enter the address manually.");
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  async function createAddress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setFieldErrors({});
    setIsSubmitting(true);
    try {
      if (!isPincodeValid && !isPincodeLookupUnavailable) {
        if (!(await lookupPincode(addressForm.pincode))) return;
      }
      if (isPincodeLookupUnavailable && (!addressForm.city.trim() || !addressForm.state.trim())) {
        setFieldError("pincode", "Enter the city and state manually to continue.");
        return;
      }
      if (isBuyNow && isGuest) {
        if (!verificationId || addressForm.phone !== verifiedPhone) {
          setError("Verify the mobile number used for this delivery address.");
          return;
        }
        setGuestAddressReady(true);
        setShowAddressForm(false);
        return;
      }
      const response = await api.post<{ data: { address: Address } }>(
        "/users/addresses",
        {
          ...addressForm,
          line2: addressForm.line2 || null,
          country: "India",
          isDefault: addresses.length === 0,
        },
      );
      setAddresses((current) => [...current, response.data.address]);
      setSelectedAddressId(response.data.address.id);
      setShowAddressForm(false);
      setAddressForm(emptyAddress);
      setIsPincodeValid(false);
    } catch (requestError) {
      if (requestError instanceof ApiError) {
        const errors = requestError.data.errors as Record<string, string[]> | undefined;
        if (errors) setFieldErrors(Object.fromEntries(Object.entries(errors).map(([key, messages]) => [key, messages[0] ?? "Invalid value"])));
      }
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Could not save this address.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  function cancelAddressEntry() {
    if (isBuyNow && isGuest && buyNowItem) {
      router.push(`/products/${buyNowItem.slug}`);
      return;
    }
    setAddressForm(emptyAddress);
    setFieldErrors({});
    setIsPincodeValid(false);
    setError("");
    if (addresses.length > 0) {
      setShowAddressForm(false);
    } else {
      router.push("/cart");
    }
  }

  async function placeOrder() {
    if (isBuyNow) {
      if (!buyNowItem) {
        setError("Could not load this product. Return to the product page and try again.");
        return;
      }
      if (isGuest && (!verificationId || !guestAddressReady || addressForm.phone !== verifiedPhone)) {
        setError("Verify your mobile number and add a delivery address before placing the order.");
        return;
      }
      if (showAddressForm || (!isGuest && !selectedAddressId)) {
        setError("Save or select a delivery address before placing the order.");
        return;
      }

      setError("");
      setIsSubmitting(true);
      try {
        const addressInput = {
          name: addressForm.name,
          phone: addressForm.phone,
          line1: addressForm.line1,
          line2: addressForm.line2 || null,
          city: addressForm.city,
          state: addressForm.state,
          pincode: addressForm.pincode,
          country: "India",
        };
        const response = await api.post<OrderResponse>("/orders/buy-now", {
          productId: buyNowItem.productId,
          variantId: buyNowItem.variantId,
          quantity: buyNowItem.quantity,
          paymentMethod,
          ...(isGuest || !selectedAddressId
            ? { address: addressInput }
            : { addressId: selectedAddressId }),
          ...(isGuest ? { verificationId } : {}),
        });
        if (isGuest) rememberGuestOrderNumber(response.data.orderNumber);
        router.push(
          `/order-confirmation/${response.data.orderNumber}${isGuest ? "?guest=true" : ""}`,
        );
      } catch (requestError) {
        setError(
          requestError instanceof ApiError
            ? requestError.message
            : "Could not place your order.",
        );
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!selectedAddressId) {
      setError("Select or add a delivery address.");
      return;
    }
    setError("");
    setIsSubmitting(true);
    try {
      const response = await api.post<OrderResponse>("/orders", {
        addressId: selectedAddressId,
        paymentMethod,
        couponCode: coupon?.code,
      });

      /*
      if (paymentMethod === "RAZORPAY" && response.data.razorpayOrderId) {
        if (response.data.dummyPayment) {
          const mockPaymentId = `pay_dummy_${Date.now()}`;
          const mockSignature = `dummy_${response.data.razorpayOrderId}_${mockPaymentId}`;
          await api.post("/payment/verify", {
            orderId: response.data.orderId,
            razorpayOrderId: response.data.razorpayOrderId,
            razorpayPaymentId: mockPaymentId,
            razorpaySignature: mockSignature,
          });
        } else {
          await loadRazorpayCheckout();
          const Razorpay = window.Razorpay;
          if (!Razorpay || !response.data.keyId) throw new Error("Razorpay Checkout is not configured.");
          await new Promise<void>((resolve, reject) => {
            const checkout = new Razorpay({
              key: response.data.keyId!,
              amount: response.data.amount ?? Math.round(response.data.total * 100),
              currency: response.data.currency ?? "INR",
              name: "Dhanvantari Ayurvedic Agencies",
              description: `Order ${response.data.orderNumber}`,
              order_id: response.data.razorpayOrderId!,
              notes: { orderNumber: response.data.orderNumber },
              theme: { color: "#21865f" },
              handler: (paymentResponse) => {
                void api.post("/payment/verify", {
                  orderId: response.data.orderId,
                  razorpayOrderId: paymentResponse.razorpay_order_id,
                  razorpayPaymentId: paymentResponse.razorpay_payment_id,
                  razorpaySignature: paymentResponse.razorpay_signature,
                }).then(() => resolve()).catch(reject);
              },
              modal: { ondismiss: () => reject(new Error("Payment was cancelled.")) },
            });
            checkout.open();
          });
        }
      }
      */

      router.push(`/order-confirmation/${response.data.orderNumber}`);
    } catch (requestError) {
      setError(
        requestError instanceof ApiError
          ? requestError.message
          : "Could not place your order.",
      );
    } finally {
      setIsSubmitting(false);
    }
  }

  async function applyCoupon() {
    setCouponError("");
    setCouponLoading(true);
    try {
      const response = await api.post<CouponResult>("/cart/coupon", { code: couponCode.trim().toUpperCase() });
      if (response.data.coupon.minimumOrder && cart && cart.subtotal < response.data.coupon.minimumOrder) {
        throw new Error(`This coupon requires a minimum order of ${formatPrice(response.data.coupon.minimumOrder)}.`);
      }
      setCoupon(response.data.coupon);
    } catch (requestError) {
      setCoupon(null);
      setCouponError(requestError instanceof ApiError ? requestError.message : requestError instanceof Error ? requestError.message : "Could not apply coupon.");
    } finally { setCouponLoading(false); }
  }

  const couponDiscount = coupon && cart
    ? Math.min(coupon.type === "PERCENTAGE" ? cart.subtotal * coupon.value / 100 : coupon.value, coupon.maximumDiscount ?? Number.POSITIVE_INFINITY, cart.subtotal)
    : 0;
  if (isLoading)
    return (
      <main className="section-container py-24 text-center text-muted-foreground">
        Loading checkout...
      </main>
    );
  if (!cart && error)
    return (
      <main className="section-container py-24 text-center">
        <h1 className="section-heading">Checkout unavailable</h1>
        <p role="alert" className="mt-4 text-sm text-destructive">{error}</p>
        <Link href="/shop" className="mt-6 inline-block text-sm font-semibold text-brand-700">
          Return to shop
        </Link>
      </main>
    );
  if (!isBuyNow && !cart?.items.length)
    return (
      <main className="section-container py-24 text-center">
        <h1 className="section-heading">Your cart is empty</h1>
        <Link
          href="/shop"
          className="mt-6 inline-block text-sm font-semibold text-brand-700"
        >
          Return to shop
        </Link>
      </main>
    );
  if (!cart || (isBuyNow && !buyNowItem))
    return (
      <main className="section-container py-24 text-center">
        <p role="alert" className="text-sm text-destructive">{error || "Could not load checkout."}</p>
        <Link href="/shop" className="mt-6 inline-block text-sm font-semibold text-brand-700">
          Return to shop
        </Link>
      </main>
    );

  return (
    <main className="section-container min-h-screen py-10 md:py-16">
      <Link
        href={buyNowItem ? `/products/${buyNowItem.slug}` : "/cart"}
        className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-brand-700"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {buyNowItem ? "Back to product" : "Back to cart"}
      </Link>
      <h1 className="section-heading mt-5">Checkout</h1>
      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_360px]">
        <section>
          {isBuyNow && isGuest && !verificationId ? (
            <div>
              <h2 className="font-display text-2xl font-bold">Verify your mobile number</h2>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                Verify your number to continue as a guest. You won’t need to create an account.
              </p>
              <GuestPhoneVerification onVerified={onGuestPhoneVerified} />
            </div>
          ) : (
          <>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-2xl font-bold">
              Delivery address
            </h2>
            {addresses.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAddressForm((current) => !current)}
                className="text-sm font-semibold text-brand-700"
              >
                {showAddressForm ? "Use saved address" : "Add new address"}
              </button>
            )}
          </div>
          {!showAddressForm && addresses.length > 0 && (
            <div className="mt-5 grid gap-3">
              {addresses.map((address) => (
                <label
                  key={address.id}
                  className={`flex cursor-pointer gap-3 border p-4 ${selectedAddressId === address.id ? "border-brand-600 bg-brand-50" : "border-border"}`}
                >
                  <input
                    type="radio"
                    name="address"
                    value={address.id}
                    checked={selectedAddressId === address.id}
                    onChange={() => setSelectedAddressId(address.id)}
                    className="mt-1 accent-brand-600"
                  />
                  <span className="text-sm leading-relaxed">
                    <strong className="block">{address.name}</strong>
                    {address.line1}
                    {address.line2 && `, ${address.line2}`}
                    <br />
                    {address.city}, {address.state} {address.pincode}
                    <br />
                    {address.phone}
                  </span>
                  {selectedAddressId === address.id && (
                    <Check
                      className="ml-auto h-5 w-5 text-brand-600"
                      aria-hidden="true"
                    />
                  )}
                </label>
              ))}
            </div>
          )}
          {isBuyNow && isGuest && guestAddressReady && !showAddressForm && (
            <div className="mt-5 border border-border p-4 text-sm">
              <strong className="block">{addressForm.name}</strong>
              {addressForm.line1}{addressForm.line2 ? `, ${addressForm.line2}` : ""}
              <br />
              {addressForm.city}, {addressForm.state} {addressForm.pincode}
              <br />
              {verifiedPhone} · Verified
              <button
                type="button"
                onClick={() => setShowAddressForm(true)}
                className="mt-3 block text-sm font-semibold text-brand-700"
              >
                Edit address
              </button>
            </div>
          )}
          {showAddressForm && (
            <form
              onSubmit={createAddress}
              className="mt-5 grid gap-4 border border-border p-5 sm:grid-cols-2"
            >
              <button
                type="button"
                onClick={useCurrentLocation}
                disabled={isLocating}
                className="inline-flex items-center gap-2 text-sm font-semibold text-brand-700 sm:col-span-2"
              >
                <LocateFixed className="h-4 w-4" />
                {isLocating ? "Finding your location..." : "Use current location"}
              </button>
              <div className="sm:col-span-2">
                <label
                  htmlFor="address-name"
                  className="mb-1 block text-sm font-medium"
                >
                  Full name <span aria-hidden="true" className="text-destructive">*</span>
                </label>
                <input
                  id="address-name"
                  required
                  value={addressForm.name}
                  onChange={(event) =>
                    updateAddress("name", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.name)}
                  className="h-10 w-full rounded-lg border border-input px-3 text-sm"
                />
                {fieldErrors.name && <p className="mt-1 text-xs text-destructive">{fieldErrors.name}</p>}
              </div>
              <div>
                <label htmlFor="address-phone" className="mb-1 block text-sm font-medium">Phone <span aria-hidden="true" className="text-destructive">*</span></label>
                {isBuyNow && isGuest ? (
                  <input id="address-phone" value={verifiedPhone} readOnly className="h-10 w-full rounded-lg border border-input bg-muted px-3 text-sm" />
                ) : (
                  <PhoneField id="address-phone" value={addressForm.phone} onChange={(value) => updateAddress("phone", value)} error={fieldErrors.phone} />
                )}
                {isBuyNow && isGuest && <span className="mt-1 block text-xs text-brand-700">Mobile number verified</span>}
              </div>
              <div>
                <label
                  htmlFor="address-pincode"
                  className="mb-1 block text-sm font-medium"
                >
                  Pincode <span aria-hidden="true" className="text-destructive">*</span>
                </label>
                <input
                  id="address-pincode"
                  required
                  pattern="[0-9]{6}"
                  inputMode="numeric"
                  maxLength={6}
                  value={addressForm.pincode}
                  onChange={(event) =>
                    updateAddress(
                      "pincode",
                      event.target.value.replace(/\D/g, "").slice(0, 6),
                    )
                  }
                  onBlur={() => void lookupPincode(addressForm.pincode)}
                  aria-invalid={Boolean(fieldErrors.pincode)}
                  className="h-10 w-full rounded-lg border border-input px-3 text-sm"
                />
                {isPincodeChecking && (
                  <span className="mt-1 block text-xs text-muted-foreground">
                    Checking pincode...
                  </span>
                )}
                {isPincodeLookupUnavailable && (
                  <span role="status" className="mt-1 block text-xs text-amber-700">
                    Lookup is unavailable. Enter the city and state manually.
                  </span>
                )}
                {isPincodeValid && (
                  <span className="mt-1 block text-xs text-brand-700">
                    City and state verified
                  </span>
                )}
                {fieldErrors.pincode && <p className="mt-1 text-xs text-destructive">{fieldErrors.pincode}</p>}
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="address-line1"
                  className="mb-1 block text-sm font-medium"
                >
                  Address <span aria-hidden="true" className="text-destructive">*</span>
                </label>
                <input
                  id="address-line1"
                  required
                  minLength={5}
                  value={addressForm.line1}
                  onChange={(event) =>
                    updateAddress("line1", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.line1)}
                  className="h-10 w-full rounded-lg border border-input px-3 text-sm"
                />
                {fieldErrors.line1 && <p className="mt-1 text-xs text-destructive">{fieldErrors.line1}</p>}
              </div>
              <div className="sm:col-span-2">
                <label
                  htmlFor="address-line2"
                  className="mb-1 block text-sm font-medium"
                >
                  Apartment, landmark{" "}
                  <span className="font-normal text-muted-foreground">
                    (optional)
                  </span>
                </label>
                <input
                  id="address-line2"
                  value={addressForm.line2}
                  onChange={(event) =>
                    updateAddress("line2", event.target.value)
                  }
                  className="h-10 w-full rounded-lg border border-input px-3 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="address-city"
                  className="mb-1 block text-sm font-medium"
                >
                  City <span aria-hidden="true" className="text-destructive">*</span>
                </label>
                <input
                  id="address-city"
                  required
                  readOnly={!isPincodeLookupUnavailable}
                  value={addressForm.city}
                  onChange={(event) => updateAddress("city", event.target.value)}
                  placeholder={isPincodeLookupUnavailable ? "Enter city" : "Enter a valid pincode first"}
                  className={`h-10 w-full rounded-lg border border-input px-3 text-sm ${isPincodeLookupUnavailable ? "bg-white" : "bg-muted"}`}
                />
              </div>
              <div>
                <label
                  htmlFor="address-state"
                  className="mb-1 block text-sm font-medium"
                >
                  State <span aria-hidden="true" className="text-destructive">*</span>
                </label>
                <input
                  id="address-state"
                  required
                  readOnly={!isPincodeLookupUnavailable}
                  value={addressForm.state}
                  onChange={(event) => updateAddress("state", event.target.value)}
                  placeholder={isPincodeLookupUnavailable ? "Enter state" : "Enter a valid pincode first"}
                  className={`h-10 w-full rounded-lg border border-input px-3 text-sm ${isPincodeLookupUnavailable ? "bg-white" : "bg-muted"}`}
                />
              </div>
              <div className="flex gap-3 sm:col-span-2">
                <button
                  type="button"
                  onClick={cancelAddressEntry}
                  disabled={isSubmitting}
                  className="h-10 flex-1 rounded-lg border border-border px-4 text-sm font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                >
                  Cancel
                </button>
                <Button
                  type="submit"
                  disabled={isPincodeChecking || (!isPincodeValid && !isPincodeLookupUnavailable)}
                  className="flex-1 bg-brand-600 text-white hover:bg-brand-700"
                  isLoading={isSubmitting}
                >
                  {isGuest && isBuyNow ? "Continue" : "Save address"}
                </Button>
              </div>
            </form>
          )}
          <div className="mt-10 border-t border-border pt-8">
            <h2 className="font-display text-2xl font-bold">Payment method</h2>
            <div className="mt-4 space-y-3">
              <button
                type="button"
                className={`flex w-full items-center gap-3 border p-4 text-left text-sm ${paymentMethod === "COD" ? "border-brand-600 bg-brand-50" : "border-border bg-white"}`}
              >
                <MapPin className="h-5 w-5 text-brand-600" aria-hidden="true" />
                <span>
                  <strong className="block">Cash on delivery</strong>Pay when
                  your order arrives.
                </span>
              </button>
              {/* Temporarily hidden until online payments are re-enabled. */}
              {/*
              <button
                type="button"
                onClick={() => setPaymentMethod("RAZORPAY")}
                className={`flex w-full items-center gap-3 border p-4 text-left text-sm ${paymentMethod === "RAZORPAY" ? "border-brand-600 bg-brand-50" : "border-border bg-white"}`}
              >
                <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white">
                  R
                </span>
                <span>
                  <strong className="block">Razorpay</strong>Secure online payment.
                </span>
              </button>
              */}
            </div>
          </div>
          </>
          )}
          {error && <p role="alert" className="mt-6 text-sm text-destructive">{error}</p>}
        </section>
        <aside className="h-fit border border-border bg-brand-50/60 p-6">
          <h2 className="font-display text-2xl font-bold">Order summary</h2>
          {buyNowItem && (
            <div className="mt-4 border-y border-border py-3 text-sm">
              <p className="font-semibold">{buyNowItem.name}</p>
              {buyNowItem.variantName && <p className="mt-1 text-muted-foreground">{buyNowItem.variantName}</p>}
              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Quantity</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="Decrease product quantity"
                    disabled={isUpdatingBuyNowQuantity || buyNowItem.quantity <= 1}
                    onClick={() => void changeBuyNowQuantity(-1)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-white text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <span className="min-w-6 text-center font-semibold tabular-nums" aria-live="polite">
                    {buyNowItem.quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase product quantity"
                    disabled={
                      isUpdatingBuyNowQuantity ||
                      buyNowItem.quantity >= Math.min(10, buyNowItem.availableStock)
                    }
                    onClick={() => void changeBuyNowQuantity(1)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-white text-foreground hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between gap-3">
                <span className="text-muted-foreground">
                  {formatPrice(buyNowItem.price)} each
                </span>
                {isUpdatingBuyNowQuantity && (
                  <span role="status" className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden="true" />
                    Updating
                  </span>
                )}
              </div>
            </div>
          )}
          <div className="mt-6 space-y-3 text-sm">
            <div className="flex justify-between">
              <span>Subtotal</span>
              <span>{formatPrice(cart.subtotal)}</span>
            </div>
            <div className="flex justify-between">
              <span>Savings</span>
              <span className="text-brand-700">
                -{formatPrice(cart.discount + couponDiscount)}
              </span>
            </div>
            {!isBuyNow && <div className="border-y border-border py-3">
              <label htmlFor="checkout-coupon" className="mb-2 block text-xs font-semibold">Coupon code</label>
              <div className="flex gap-2"><input id="checkout-coupon" value={couponCode} onChange={(event) => setCouponCode(event.target.value.toUpperCase())} disabled={Boolean(coupon)} className="h-10 min-w-0 flex-1 border border-input bg-white px-3 text-sm" placeholder="Enter code" /><button type="button" onClick={() => coupon ? (setCoupon(null), setCouponCode("")) : void applyCoupon()} disabled={couponLoading || (!coupon && !couponCode.trim())} className="h-10 border border-brand-700 px-3 text-xs font-semibold text-brand-700 disabled:opacity-50">{couponLoading ? "Checking" : coupon ? "Remove" : "Apply"}</button></div>
              {coupon && <p className="mt-2 text-xs text-brand-700">{coupon.code} applied{coupon.description ? ` · ${coupon.description}` : ""}</p>}
              {couponError && <p role="alert" className="mt-2 text-xs text-destructive">{couponError}</p>}
            </div>}
            <div className="flex justify-between">
              <span>Shipping</span>
              <span>{formatPrice(cart.shippingCharge)}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
              <span>Total</span>
              <span>{formatPrice(cart.total - couponDiscount)}</span>
            </div>
          </div>
          <Button
            type="button"
            onClick={() => void placeOrder()}
            disabled={
              isUpdatingBuyNowQuantity ||
              showAddressForm ||
              (isBuyNow
                ? (isGuest ? !verificationId || !guestAddressReady : !selectedAddressId)
                : !selectedAddressId)
            }
            isLoading={isSubmitting}
            className="mt-6 w-full bg-brand-600 text-white hover:bg-brand-700"
          >
            Place COD order
          </Button>
        </aside>
      </div>
    </main>
  );
}
