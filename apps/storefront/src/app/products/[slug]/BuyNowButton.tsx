"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function BuyNowButton({
  productId,
  slug,
  variantId,
  disabled,
}: {
  productId: string;
  slug: string;
  variantId?: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [isNavigating, setIsNavigating] = useState(false);

  function startCheckout() {
    const params = new URLSearchParams({
      mode: "buy-now",
      productId,
      slug,
      quantity: "1",
    });
    if (variantId) params.set("variantId", variantId);
    setIsNavigating(true);
    router.push(`/checkout?${params.toString()}`);
  }

  return (
    <Button
      type="button"
      size="lg"
      variant="outline"
      className="w-full border-brand-600 text-brand-700 hover:bg-brand-50"
      onClick={startCheckout}
      disabled={disabled || isNavigating}
      isLoading={isNavigating}
    >
      {!isNavigating && <ShoppingBag className="mr-2 h-5 w-5" aria-hidden="true" />}
      {disabled ? "Out of stock" : "Buy now"}
    </Button>
  );
}
