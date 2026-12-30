export interface ShippingData {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  /** Las claves son las del formulario de envío de la tienda (ver CartView). */
  address1?: string;
  postcode?: string;
  city?: string;
  nif?: string;
  country?: string;
  companyName?: string;
  province?: string;
  /** Claves antiguas (pedidos viejos): se leen como reserva. */
  address?: string;
  zip?: string;
}

export interface OrderItem {
  id: number;
  product_id?: number;
  product_name?: string;
  quantity: number;
  price: number;
}

export interface OrderNote {
  id: number;
  note: string;
  /** La ve el cliente: enviada por correo y en «Mis pedidos» de su cuenta. */
  is_customer_note: boolean;
  /** La escribió el cliente desde su cuenta (respuesta a una nota). */
  from_customer?: boolean;
  created_by: string;
  created_at: string;
}

/** Estados que existen hoy en la tienda (el aviso de Stripe pone «paid»; los reembolsos, «refunded»/«partially_refunded»…). */
export type OrderStatus =
  | 'pending' | 'processing' | 'completed' | 'cancelled'
  | 'paid' | 'refunded' | 'partially_refunded' | 'pending_payment' | 'payment_failed' | 'payment_amount_mismatch' | 'shipped' | 'delivered';
export type DropshippingStatus = 'not_sent' | 'pending_bihr' | 'ordered' | 'shipped' | 'cancelled' | 'error';

export interface RefundRequest {
  id: number;
  scope: 'full' | 'partial';
  items: Array<{ itemId: number; productId?: number | null; name: string; quantity: number; priceCents: number }>;
  /** Importe estimado en euros. */
  amount: number;
  reasonCode: string;
  reasonLabel: string;
  reason: string;
  status: 'pending' | 'refunded' | 'rejected';
  adminNote: string | null;
  /** Importe reembolsado en euros. */
  refunded: number;
  createdAt: string;
  resolvedAt: string | null;
}

export interface Order {
  id: number;
  status: OrderStatus;
  createdAt: string;
  paymentId?: string;
  stripe_charge_id?: string;
  refunded_amount?: number;
  invoiceNumber?: string;
  /** Cobro registrado por la tienda (ISO), o null si no consta. No es lo que dice Stripe: eso lo da el detalle del pedido. */
  paidAt?: string | null;
  paymentMethod?: string | null;
  lastPaymentError?: string | null;
  subtotal: number;
  shippingCost: number;
  discountAmount: number;
  total: number;
  dropshippingStatus: DropshippingStatus;
  trackingNumber?: string;
  trackingUrl?: string;
  /** Correo de seguimiento al cliente: cuándo se envió y con qué número. */
  trackingEmailSentAt?: string | null;
  deliveredAt?: string | null;
  reviewEmailSentAt?: string | null;
  trackingEmailNumber?: string | null;
  bihrTicketId?: string;
  /** Carrito creado en Bihr (API v3) y estado de la petición. */
  bihrRequestId?: string | null;
  bihrCartId?: string | null;
  bihrCartStatus?: string | null;
  bihrOrderId?: string | null;
  /** Lo que Bihr cobra por el envío, en céntimos. */
  bihrDeliveryCost?: number | null;
  bihrTotal?: number | null;
  /** Si Bihr puede entregar esa referencia directamente al cliente. */
  bihrDropshippingOk?: boolean | null;
  /** Si el carrito ya tiene modo de entrega (sin él no se puede confirmar). */
  bihrDeliveryModeOk?: boolean | null;
  bihrMessage?: string | null;
  shippingData: ShippingData;
  items: OrderItem[];
  refundRequests?: RefundRequest[];
}

export interface ProductImage {
  src: string;
  url?: string;
  alt?: string;
}

export interface ProductCompatibilityEntry {
  brand: string;
  model: string;
  year?: string;
}

export type ProductStatus = 'published' | 'draft' | 'out_of_stock';

export interface LinkedProduct {
  id: number;
  name: string;
  sku: string;
}

export interface Product {
  /** Código de modelo: agrupa variantes (talla/color) en una sola ficha */
  family_code?: string | null;
  variant_options?: Record<string, string> | null;
  id: number;
  name: string;
  sku: string;
  description?: string;
  price: number;
  sale_price?: number;
  cost?: number;
  stock: number;
  /** Fecha prevista de reaprovisionamiento de Bihr (llega como ISO: se muestra la parte de la fecha). */
  restock_date?: string | null;
  status: ProductStatus;
  images: ProductImage[] | string;
  compatibility: ProductCompatibilityEntry[] | string;
  brand?: string;
  barcode?: string;
  supplier_code?: string;
  weight_g?: number;
  length_mm?: number;
  width_mm?: number;
  height_mm?: number;
  dropshipping: boolean;
  ondemand: boolean;
  delivery_plant?: string;
  category_id?: number;
  category2_id?: number;
  category3_id?: number;
  category2?: string;
  category3?: string;
  created_at?: string;
  type: 'simple' | 'variable';
  upsells?: LinkedProduct[];
  crossSells?: LinkedProduct[];
}

export interface VariationAttribute {
  attribute_id: number;
  term_id: number;
}

export interface Variation {
  id: number;
  sku?: string;
  price?: string;
  stock_quantity?: number;
  stock_status: 'instock' | 'outofstock';
  attributes: VariationAttribute[];
}

export type UserRole = 'customer' | 'admin';

export interface UserBilling {
  address_1?: string;
  city?: string;
  postcode?: string;
  phone?: string;
}

export interface User {
  id: number;
  wp_id?: number;
  wpId?: number;
  username?: string;
  firstName?: string;
  lastName?: string;
  email: string;
  role: UserRole;
  billing?: UserBilling | string;
  garage?: any;
  userCart?: any;
  phone?: string;
  address?: string;
  city?: string;
  postcode?: string;
  totalOrders?: number;
  totalSpentCents?: number;
  createdAt?: string;
}

export type CouponType = 'percent' | 'fixed' | 'free_shipping';

export interface Coupon {
  id: number;
  code: string;
  type: CouponType;
  value: number;
  times_used: number;
  max_uses: number;
  expires_at?: string;
  active: boolean;
  /** Compra mínima en céntimos (0 = sin mínimo). */
  min_amount?: number;
}

export interface CartItem {
  id?: number;
  product_id?: number;
  name?: string;
  title?: string;
  sku?: string;
  price: number;
  price_cents?: number;
  regularPrice?: number;
  salePrice?: number | null;
  quantity: number;
  image?: string;
  image_url?: string;
  slug?: string;
  category?: string;
  categorySlug?: string;
  inStock?: boolean;
  stock?: number;
}

export interface Cart {
  id: number;
  userId?: number;
  user_id?: number;
  userEmail?: string;
  customer_email?: string;
  userFirstName?: string;
  userLastName?: string;
  userUsername?: string;
  customer_name?: string;
  customer_phone?: string;
  sessionToken?: string;
  session_token?: string;
  updatedAt?: string;
  updated_at?: string;
  isDeleted?: 0 | 1;
  is_deleted?: number;
  items: CartItem[];
  total_cents?: number;
  status?: 'active' | 'abandoned';
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  parent_id?: number;
  depth: number;
  product_count?: number;
}

export interface VehicleBrand {
  id: number;
  name: string;
}

export interface VehicleModel {
  id: number;
  name: string;
  brand_name: string;
  brand_id: number;
}

export interface AttributeTerm {
  id: number;
  name: string;
}

export interface GlobalAttribute {
  id: number;
  name: string;
  terms: AttributeTerm[];
}

export interface SeoLink {
  id: number;
  keyword: string;
  url: string;
  active: boolean;
}

export interface AdminSession {
  /** JWT de admin devuelto por /api/auth?action=login */
  token?: string;
  jwt?: string;
  user_id?: string;
  user_email?: string;
  /** admin o asesor (los asesores solo ven el chat). */
  role?: string;
  wp_id?: string;
  email?: string;
  user?: {
    id?: string;
    role?: string;
    emailAddresses?: { emailAddress: string }[];
    publicMetadata?: { wp_id?: string };
  };
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface Review {
  id: number;
  product_id: number;
  product_name?: string;
  product_sku?: string;
  product_images?: any;
  user_id?: number;
  user_email?: string;
  username?: string;
  rating: number;
  title?: string;
  content?: string;
  verified_purchase: boolean;
  status: ReviewStatus;
  created_at: string;
  updated_at?: string;
}

