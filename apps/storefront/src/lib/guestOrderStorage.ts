const STORAGE_KEY = "dhanvantari.recent-guest-order-numbers";
const MAX_SAVED_ORDERS = 5;

export function getRecentGuestOrderNumbers(): string[] {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return [];

    const parsed: unknown = JSON.parse(saved);
    if (!Array.isArray(parsed)) return [];

    return parsed.filter(
      (value): value is string =>
        typeof value === "string" &&
        value.length <= 100 &&
        /^DHV-[A-Z0-9-]+$/i.test(value),
    ).slice(0, MAX_SAVED_ORDERS);
  } catch (error) {
    console.warn("Could not read recent guest order numbers from this browser.", error);
    return [];
  }
}

export function rememberGuestOrderNumber(orderNumber: string): boolean {
  try {
    const recent = getRecentGuestOrderNumbers().filter((saved) => saved !== orderNumber);
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([orderNumber, ...recent].slice(0, MAX_SAVED_ORDERS)),
    );
    return true;
  } catch (error) {
    console.warn("Could not save this guest order number for quick access.", error);
    return false;
  }
}
