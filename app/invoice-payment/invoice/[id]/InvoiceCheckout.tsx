"use client";

import { useCallback } from "react";

import { loadStripe } from "@stripe/stripe-js";

import {
  EmbeddedCheckoutProvider,
  EmbeddedCheckout,
} from "@stripe/react-stripe-js";

import {
  createInvoiceCheckout,
} from "./actions";

const stripePromise = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!
);

type Props = {
  invoiceId: string;
  token: string;
};

export default function InvoiceCheckout({
  invoiceId,
  token,
}: Props) {
  const fetchClientSecret = useCallback(
    () => createInvoiceCheckout(
      invoiceId,
      token
    ),
    [invoiceId, token]
  );

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <EmbeddedCheckoutProvider
        stripe={stripePromise}
        options={{
          fetchClientSecret,
        }}
      >
        <EmbeddedCheckout />
      </EmbeddedCheckoutProvider>
    </div>
  );
}