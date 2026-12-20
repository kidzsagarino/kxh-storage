import "server-only";

import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

function getSecret() {
  const secret = process.env.INVOICE_PAYMENT_SECRET;

  if (!secret) {
    throw new Error(
      "INVOICE_PAYMENT_SECRET is missing"
    );
  }

  return secret;
}

export function generateInvoicePaymentToken(
  invoiceId: string
): string {
  return createHmac("sha256", getSecret())
    .update(`manual-invoice:${invoiceId}`)
    .digest("hex");
}

export function verifyInvoicePaymentToken(
  invoiceId: string,
  token: string
): boolean {
  if (!/^[a-f0-9]{64}$/.test(token)) {
    return false;
  }

  const expected = generateInvoicePaymentToken(
    invoiceId
  );

  return timingSafeEqual(
    Buffer.from(expected, "hex"),
    Buffer.from(token, "hex")
  );
}

export function getInvoicePaymentUrl(
  invoiceId: string
): string {
  const baseUrl =
    process.env.NEXT_PUBLIC_APP_URL;

  if (!baseUrl) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL is missing"
    );
  }

  const token =
    generateInvoicePaymentToken(invoiceId);

  const url = new URL(
    `/invoice-payment/invoice/${encodeURIComponent(invoiceId)}`,
    baseUrl
  );

  url.searchParams.set("token", token);

  return url.toString();
}