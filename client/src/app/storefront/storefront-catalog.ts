export const storefrontCategories = ['Tops', 'Dresses', 'Bottoms', 'Outerwear'] as const;
export type StorefrontCategory = typeof storefrontCategories[number];

export interface StorefrontProduct {
  readonly name: string;
  readonly styleCode: string;
  readonly category: StorefrontCategory;
  readonly type: string;
  readonly price: number;
  readonly sizes: readonly string[];
}

// Preview data from the DasaMode sample catalog.
export const storefrontProducts: readonly StorefrontProduct[] = [
  { name: "Sage Tie-Neck Blouse", styleCode: "DM-BL-101", category: "Tops", type: "Blouse", price: 69.0, sizes: ["S", "M"] },
  { name: "Ivory Eyelet Blouse", styleCode: "DM-BL-102", category: "Tops", type: "Blouse", price: 74.0, sizes: ["M", "L"] },
  { name: "Navy Everyday Crew Tee", styleCode: "DM-TS-101", category: "Tops", type: "T-Shirt", price: 32.0, sizes: ["XS", "S"] },
  { name: "Clay Stripe Boxy Tee", styleCode: "DM-TS-102", category: "Tops", type: "T-Shirt", price: 36.0, sizes: ["S", "M"] },
  { name: "Olive Belted Shirt Dress", styleCode: "DM-DR-101", category: "Dresses", type: "Dress", price: 109.0, sizes: ["M", "L"] },
  { name: "Midnight Floral Wrap Dress", styleCode: "DM-DR-102", category: "Dresses", type: "Dress", price: 119.0, sizes: ["S", "M"] },
  { name: "Stone Pleated Wide-Leg Trousers", styleCode: "DM-TR-101", category: "Bottoms", type: "Trousers", price: 89.0, sizes: ["S", "M"] },
  { name: "Charcoal Pull-On Ankle Trousers", styleCode: "DM-TR-102", category: "Bottoms", type: "Trousers", price: 79.0, sizes: ["M", "L"] },
  { name: "Indigo High-Rise Straight Jeans", styleCode: "DM-JN-101", category: "Bottoms", type: "Jeans", price: 98.0, sizes: ["28", "30"] },
  { name: "Washed Black Wide-Leg Jeans", styleCode: "DM-JN-102", category: "Bottoms", type: "Jeans", price: 104.0, sizes: ["30", "32"] },
  { name: "Sand Utility Jacket", styleCode: "DM-JK-101", category: "Outerwear", type: "Jacket", price: 125.0, sizes: ["S", "M"] },
  { name: "Forest Quilted Liner Jacket", styleCode: "DM-JK-102", category: "Outerwear", type: "Jacket", price: 139.0, sizes: ["M", "L"] },
];

export function storefrontImage(product: StorefrontProduct): string {
  return `storefront/${product.styleCode.toLowerCase()}.webp`;
}
