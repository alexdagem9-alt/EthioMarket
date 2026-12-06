// Effective-price SQL fragments (one place so list/detail/cart/checkout never disagree)
const SALE_ACTIVE = `(p.sale_price IS NOT NULL AND (p.sale_starts_at IS NULL OR now() >= p.sale_starts_at) AND (p.sale_ends_at IS NULL OR now() <= p.sale_ends_at))`;
const PRODUCT_PRICE = `(CASE WHEN ${SALE_ACTIVE} THEN p.sale_price ELSE p.base_price END)`;
const VARIANT_PRICE = `COALESCE(v.price_override, ${PRODUCT_PRICE})`;
module.exports = { SALE_ACTIVE, PRODUCT_PRICE, VARIANT_PRICE };
