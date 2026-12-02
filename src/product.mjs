import {observation} from "./provenance.mjs";
import { blockedHtml, failureResult } from "./load-control.mjs";
// Product detail (PDP) fetching and extraction for tesco.ie.
// Verified 2026-10-25 against a live PDP capture: the product page embeds one
// full ProductType entry in the same SSR cache shape as the PLP, with an
// inline `details` object (ProductDetailsType) carrying ingredients,
// nutrition, origin, pack size and more.

import { scanTypenameObjects } from "./extract.mjs";

/** Canonical product page URL (verified 2026-10-25). */
export const PRODUCT_URL = (id) =>
  `https://www.tesco.ie/shop/en-IE/products/${encodeURIComponent(id)}`;

export function normalizeProductDetail(raw) {
  if (!raw?.id) return null;
  const d = raw.details ?? {};
  const flat = (list, map) => (Array.isArray(list) ? list.map(map).filter(Boolean) : null);
  return {
    id: String(raw.id),
    tpnb: raw.tpnb != null ? String(raw.tpnb) : null,
    name: raw.title ?? raw.name ?? null,
    brand: raw.brandName ?? raw.brand ?? null,
    price: raw.price?.actual ?? null,
    currency: "EUR",
    unitPrice:
      raw.price?.unitPrice != null
        ? { price: raw.price.unitPrice, per: raw.price.unitOfMeasure ?? null }
        : null,
    promo: raw.promotions?.[0]?.offerText ?? raw.promotions?.[0]?.description ?? null,
    isForSale: raw.isForSale ?? null,
    status: raw.status ?? null,
    image: raw.defaultImageUrl ?? raw.media?.defaultImage?.url ?? null,
    url: PRODUCT_URL(raw.id),
    category: {
      aisle: raw.aisleName ?? null,
      department: raw.departmentName ?? null,
      superDepartment: raw.superDepartmentName ?? null,
    },
    details: {
      features: d.features ?? null,
      productMarketing: d.productMarketing ?? null,
      brandMarketing: d.brandMarketing ?? null,
      manufacturerMarketing: d.manufacturerMarketing ?? null,
      ingredients: d.ingredients ?? null,
      additives: d.additives ?? null,
      allergens: d.allergens ?? null,
      nutrition: flat(d.nutrition, (n) =>
        n?.name ? { name: n.name, per100: n.value1 ?? null, perServing: n.value2 ?? null, ri: n.value3 ?? null } : null
      ),
      storage: d.storage ?? null,
      origin: flat(d.originInformation, (o) => (o ? { title: o.title ?? null, value: o.value ?? null } : null)),
      packSize: flat(d.packSize, (p) =>
        p?.value != null ? `${p.value}${p.units ?? ""}`.trim() : null
      ),
      netContents: d.netContents ?? null,
      preparationAndUsage: d.preparationAndUsage ?? null,
      cookingInstructions: d.cookingInstructions ?? null,
      safetyWarning: d.safetyWarning ?? null,
      warnings: d.warnings ?? null,
    },
  };
}

/**
 * Extract the product from PDP HTML.
 * Returns { status: "ok"|"no_cache"|"no_match", product? } — no_cache means
 * challenge page or changed shape, never "product does not exist".
 * With expectedId, only the entry whose id matches is returned: a populated
 * cache without the requested id is "no_match", never the wrong product.
 */
export function extractProductDetail(html, expectedId) {
  const found = [];
  for (const m of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) {
    const text = m[1];
    if (!/"__typename"\s*:\s*"ProductType"/.test(text)) continue;
    for (const raw of scanTypenameObjects(text, "ProductType")) {
      const p = normalizeProductDetail(raw);
      if (p) found.push(p);
    }
  }
  if (found.length === 0) return { status: "no_cache" };
  if (expectedId == null) return { status: "ok", product: found[0] };
  const match = found.find((p) => p.id === String(expectedId));
  return match ? { status: "ok", product: match } : { status: "no_match" };
}

/**
 * Fetch and normalize one product by tesco.ie product id. Fetcher injected.
 */
export async function getProduct(fetchPage, id) {
  const clean = String(id ?? "").trim();
  if (!/^\d{5,15}$/.test(clean)) {
    return { id: clean, status: "fetch_error", error: "id must be the numeric tesco.ie product id" };
  }
  try {
    const html = await fetchPage(PRODUCT_URL(clean));
    const provenance = observation(PRODUCT_URL(clean));
    if (blockedHtml(html)) return {id:clean,status:"blocked",error:"Challenge or denial page; no bypass attempted"};
    const { status, product } = extractProductDetail(html, clean);
    if (status === "no_cache") {
      return {
        id: clean,
        status: "no_cache",
        error: "tesco.ie did not return its product cache (challenge page or changed page shape).",
      };
    }
    if (status === "no_match") {
      return {
        id: clean,
        status: "no_match",
        error:
          "The page carried a product cache but not the requested id (changed page shape or a different product). Not proof the product does not exist.",
      };
    }
    return { id: clean, status: "ok", product, provenance };
  } catch (e) {
    return {id:clean,...failureResult(e)};
  }
}
