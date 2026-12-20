import { notFound } from "next/navigation";

import { prisma } from "@/src/lib/prisma";

import {
  verifyInvoicePaymentToken,
} from "@/app/lib/invoices/payment-url";

import {
  money,
  displayDate,
} from "@/app/lib/invoices/config";

import InvoiceCheckout from "./InvoiceCheckout";
import CrispChat from "@/app/components/chat/CrispChat";
import Nav from "@/app/components/MobileNav";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata = {
  title: "Invoice Payment | KXH",
  robots: {
    index: false,
    follow: false,
  },
  referrer: "no-referrer" as const,
};

type Props = {
  params: Promise<{
    id: string;
  }>;

  searchParams: Promise<{
    token?: string;
  }>;
};

export default async function InvoicePaymentPage({
  params,
  searchParams,
}: Props) {
  const { id } = await params;
  const { token } = await searchParams;

  if (
    !token ||
    !verifyInvoicePaymentToken(id, token)
  ) {
    notFound();
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id },

    include: {
      items: true,
    },
  });

  if (!invoice) {
    notFound();
  }

  const paid = invoice.status === "PAID";
  const voided = invoice.status === "VOID";

  const canPay =
    ["DRAFT", "SENT"].includes(invoice.status) &&
    invoice.totalMinor > 0;

  return (
    <div className="min-h-dvh bg-white text-black">

      <Nav />
      <CrispChat />

      <main className="mx-auto w-full max-w-7xl px-5 pb-24 pt-28 sm:px-8 lg:px-12">

        {/* Page heading */}
        <header className="mb-10">

          <p className="text-xs font-medium uppercase tracking-[0.2em] text-neutral-500">
            KXH Storage & Logistics
          </p>

          <h1 className="mt-3 text-3xl font-semibold tracking-tight sm:text-4xl">
            Invoice payment
          </h1>

          <p className="mt-3 text-sm leading-relaxed text-neutral-500">
            Review your invoice and complete your
            payment securely online.
          </p>

        </header>

        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-12">

          {/* Invoice summary */}
          <section className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-6 sm:p-8 lg:sticky lg:top-28">

            {/* Invoice header */}
            <div className="flex flex-wrap items-start justify-between gap-4">

              <div>
                <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">
                  Invoice
                </p>

                <h2 className="mt-2 text-xl font-semibold tracking-tight">
                  {invoice.invoiceNumber}
                </h2>
              </div>

              <div className="inline-flex items-center gap-2 rounded-full border border-neutral-200 px-3 py-1.5">

                <span
                  className={`h-2 w-2 rounded-full ${
                    paid
                      ? "bg-green-500"
                      : voided
                        ? "bg-red-500"
                        : "bg-amber-500"
                  }`}
                />

                <span className="text-xs font-medium">
                  {paid
                    ? "Paid"
                    : voided
                      ? "Voided"
                      : canPay
                        ? "Awaiting payment"
                        : "Not payable"}
                </span>

              </div>

            </div>

            {/* Amount */}
            <div className="mt-7 rounded-xl bg-neutral-50 p-6">

              <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">
                {paid ? "Amount paid" : "Invoice total"}
              </p>

              <p className="mt-3 break-words text-4xl font-semibold tracking-tight tabular-nums sm:text-5xl">
                {money(invoice.totalMinor)}
              </p>

              <div className="mt-4 flex items-center gap-2 text-sm text-neutral-500">

                <svg
                  className="h-4 w-4 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <rect
                    x="3"
                    y="5"
                    width="18"
                    height="16"
                    rx="2"
                  />

                  <path d="M16 3v4M8 3v4M3 10h18" />
                </svg>

                Due {displayDate(invoice.dueDate)}

              </div>

            </div>

            {/* Invoice items */}
            <div className="mt-8">

              <h3 className="text-sm font-semibold">
                Invoice details
              </h3>

              <div className="mt-4 divide-y divide-neutral-100">

                {invoice.items.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-start justify-between gap-4 py-4"
                  >

                    <div className="min-w-0">

                      <p className="whitespace-pre-wrap break-words text-sm font-medium leading-relaxed">
                        {item.description}
                      </p>

                      <p className="mt-1 text-xs text-neutral-500">
                        Quantity: {item.quantity}
                      </p>

                    </div>

                    <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums">
                      {money(item.totalMinor)}
                    </span>

                  </div>
                ))}

              </div>

            </div>

            {/* Invoice totals */}
            <div className="mt-4 space-y-4 border-t border-neutral-200 pt-5">

              <div className="flex justify-between gap-4 text-sm">

                <span className="text-neutral-500">
                  Subtotal
                </span>

                <span className="font-medium tabular-nums">
                  {money(invoice.subtotalMinor)}
                </span>

              </div>

              <div className="flex justify-between gap-4 text-sm">

                <span className="text-neutral-500">
                  Tax ({invoice.taxPercent}%)
                </span>

                <span className="font-medium tabular-nums">
                  {money(invoice.taxMinor)}
                </span>

              </div>

              <div className="flex items-center justify-between gap-4 border-t border-neutral-200 pt-5">

                <span className="text-sm font-semibold">
                  Total
                </span>

                <span className="text-2xl font-semibold tracking-tight tabular-nums">
                  {money(invoice.totalMinor)}
                </span>

              </div>

            </div>

          </section>

          {/* Payment section */}
          <section className="min-w-0">

            {canPay ? (
              <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-8">

                <div className="mb-6 px-2 sm:px-0">

                  <div className="flex items-center gap-2">

                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.5}
                    >
                      <rect
                        x="3"
                        y="5"
                        width="18"
                        height="14"
                        rx="2"
                      />

                      <path d="M3 10h18" />
                    </svg>

                    <h2 className="text-lg font-semibold tracking-tight">
                      Payment details
                    </h2>

                  </div>

                  <p className="mt-2 text-sm text-neutral-500">
                    Enter your payment information below.
                  </p>

                </div>

                <div className="min-w-0 w-full">

                  <InvoiceCheckout
                    invoiceId={invoice.id}
                    token={token}
                  />

                </div>

              </div>
            ) : (
              <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center sm:p-12">

                <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-neutral-100">

                  {paid ? (
                    <svg
                      className="h-10 w-10"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.5}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5 13l4 4L19 7"
                      />
                    </svg>
                  ) : (
                    <svg
                      className="h-10 w-10"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={1.5}
                    >
                      <circle cx="12" cy="12" r="9" />

                      <path
                        strokeLinecap="round"
                        d="M12 8v4m0 4h.01"
                      />
                    </svg>
                  )}

                </div>

                <h2 className="text-2xl font-semibold tracking-tight">

                  {paid
                    ? "Invoice already paid"
                    : voided
                      ? "Invoice voided"
                      : "Invoice not payable"}

                </h2>

                <p className="mt-3 text-sm leading-relaxed text-neutral-500">

                  {paid
                    ? "Your payment has been received. No additional payment is required."
                    : "This invoice is no longer available for online payment."}

                </p>

                {paid && (
                  <a
                    href={
                      `/invoice-payment/invoice/${encodeURIComponent(invoice.id)}` +
                      `/success?token=${encodeURIComponent(token)}`
                    }
                    className="mt-8 flex h-12 w-full items-center justify-center rounded-lg bg-black text-sm font-medium text-white transition-colors hover:bg-neutral-800"
                  >
                    View payment confirmation
                  </a>
                )}

                <a
                  href="/"
                  className="mt-4 inline-block text-sm font-medium text-neutral-500 transition-colors hover:text-black"
                >
                  Return to homepage
                </a>

              </div>
            )}

            {/* Security footer */}
            <footer className="mt-6 text-center">

              <div className="flex items-center justify-center gap-2 text-xs text-neutral-500">

                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                  strokeWidth={1.5}
                >
                  <rect
                    x="5"
                    y="10"
                    width="14"
                    height="11"
                    rx="2"
                  />

                  <path d="M8 10V7a4 4 0 018 0v3" />
                </svg>

                Secure payment powered by Stripe

              </div>

              <p className="mt-2 text-xs leading-relaxed text-neutral-400">
                Your payment information is securely
                processed by Stripe.
              </p>

            </footer>

          </section>

        </div>

        <footer className="mt-16 border-t border-neutral-200 pt-6 text-center">

          <p className="text-sm font-semibold tracking-tight">
            KXH Storage & Logistics
          </p>

          <p className="mt-2 text-xs text-neutral-400">
            © {new Date().getFullYear()} KXH Storage & Logistics.
            All rights reserved.
          </p>

        </footer>

      </main>

    </div>
  );
}