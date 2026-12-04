export type DiscountType = "none" | "percentage" | "fixed";
export type SaleDiscountGroup = "medical" | "retail";

const RETAIL_CATEGORIES = new Set(["pet food", "litter", "accessories"]);

export function getSaleDiscountGroup(itemType: string, inventoryCategory?: string | null): SaleDiscountGroup {
  const category = inventoryCategory?.trim().toLowerCase() || "";
  return itemType === "product" && RETAIL_CATEGORIES.has(category) ? "retail" : "medical";
}

export function calculateDiscountAmount(type: string, value: number, subtotal: number): number {
  const base = Math.max(0, subtotal);
  const amount = type === "percentage" ? base * Math.max(0, value) / 100 : type === "fixed" ? Math.max(0, value) : 0;
  return Math.min(amount, base);
}
