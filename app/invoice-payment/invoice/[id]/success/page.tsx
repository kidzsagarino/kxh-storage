import Stripe from "stripe";
import { notFound } from "next/navigation";

import { prisma } from "@/src/lib/prisma";

import {
    verifyInvoicePaymentToken,
} from "@/app/lib/invoices/payment-url";

import {
    confirmInvoicePayment,
} from "@/app/lib/invoices/payment-webhook";
import CrispChat from "@/app/components/chat/CrispChat";
import Nav from "@/app/components/MobileNav";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const stripe = new Stripe(
    process.env.STRIPE_SECRET_KEY!
);

type Props = {
    params: Promise<{
        id: string;
    }>;

    searchParams: Promise<{
        token?: string;
        session_id?: string;
    }>;
};

export default async function PaymentSuccessPage({
    params,
    searchParams,
}: Props) {
    const { id } = await params;
    const { token, session_id } = await searchParams;

    // Validate payment token.
    if (
        !token ||
        !verifyInvoicePaymentToken(id, token)
    ) {
        notFound();
    }

    // Retrieve invoice.
    let invoice = await prisma.invoice.findUnique({
        where: { id },
    });

    if (!invoice) {
        notFound();
    }

    // Verify payment if invoice is not yet paid.
    if (
        ["DRAFT", "SENT"].includes(invoice.status) &&
        invoice.stripeCheckoutSessionId
    ) {
        try {
            const checkoutSessionId =
                invoice.stripeCheckoutSessionId;

            // Validate session ID from the URL.
            if (
                session_id &&
                session_id !== checkoutSessionId
            ) {
                throw new Error("Checkout session mismatch");
            }

            const session =
                await stripe.checkout.sessions.retrieve(
                    checkoutSessionId
                );

            console.log("[STRIPE DEBUG]", {
                sessionId: session.id,
                status: session.status,
                paymentStatus: session.payment_status,
                amount: session.amount_total,
                currency: session.currency,
                metadata: session.metadata,
            });

            // Confirm that the session belongs to this invoice.
            if (
                session.metadata?.invoiceId !== invoice.id ||
                session.metadata?.paymentType !== "MANUAL_INVOICE"
            ) {
                throw new Error("Invalid invoice payment session");
            }

            // Confirm payment and update database.
            if (
                session.status === "complete" &&
                session.payment_status === "paid"
            ) {
                await confirmInvoicePayment(session);
            }

        } catch (error) {
            console.error(
                "[INVOICE PAYMENT CONFIRMATION]",
                error
            );
        }

        // Retrieve the updated invoice.
        invoice = await prisma.invoice.findUnique({
            where: { id },
        });

        if (!invoice) {
            notFound();
        }
    }

    const paid = invoice.status === "PAID";
    const voided = invoice.status === "VOID";

    console.log("[INVOICE STATUS]", {
        invoiceNumber: invoice.invoiceNumber,
        status: invoice.status,
        stripePaymentIntentId:
            invoice.stripePaymentIntentId,
    });

    return (
        <div className="min-h-dvh bg-white text-black">

            <Nav />
            <CrispChat />

            <main className="flex min-h-dvh items-center justify-center px-5 pb-24 pt-28 sm:px-8">

                <div className="w-full max-w-[440px]">

                    <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm sm:p-10">

                        {/* Status icon */}
                        <div className="mx-auto mb-6 flex h-20 w-20 items-center justify-center rounded-full bg-neutral-100">

                            {paid ? (
                                <svg
                                    className="h-10 w-10 text-black"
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
                            ) : voided ? (
                                <svg
                                    className="h-10 w-10 text-black"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={1.5}
                                >
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M6 18L18 6M6 6l12 12"
                                    />
                                </svg>
                            ) : (
                                <svg
                                    className="h-10 w-10 text-neutral-500"
                                    fill="none"
                                    viewBox="0 0 24 24"
                                    stroke="currentColor"
                                    strokeWidth={1.5}
                                >
                                    <circle cx="12" cy="12" r="9" />
                                    <path
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        d="M12 7v5l3 3"
                                    />
                                </svg>
                            )}

                        </div>

                        {/* Heading */}
                        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
                            {paid
                                ? "Payment successful"
                                : voided
                                    ? "Invoice voided"
                                    : "Payment pending"}
                        </h1>

                        <p className="mt-3 text-sm leading-relaxed text-neutral-500">
                            {paid
                                ? "Thank you. Your payment has been received successfully."
                                : voided
                                    ? "This invoice is no longer payable."
                                    : "We are currently verifying your payment."}
                        </p>

                        {/* Invoice details */}
                        <div className="mt-8 rounded-xl bg-neutral-50 p-5">

                            <div className="flex items-center justify-between gap-4">
                                <span className="text-sm text-neutral-500">
                                    Invoice
                                </span>

                                <span className="text-sm font-semibold">
                                    {invoice.invoiceNumber}
                                </span>
                            </div>

                            <div className="my-4 border-t border-neutral-200" />

                            <p className="text-xs uppercase tracking-widest text-neutral-500">
                                {paid ? "Amount paid" : "Invoice total"}
                            </p>

                            <p className="mt-2 text-4xl font-semibold tracking-tight tabular-nums">
                                {new Intl.NumberFormat("en-GB", {
                                    style: "currency",
                                    currency: "GBP",
                                }).format(invoice.totalMinor / 100)}
                            </p>

                            <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3 py-1.5">

                                <span
                                    className={`h-2 w-2 rounded-full ${paid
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
                                            : "Awaiting confirmation"}
                                </span>

                            </div>

                        </div>

                        {/* Pending payment message */}
                        {!paid && !voided && (
                            <p className="mt-6 text-xs leading-relaxed text-neutral-500">
                                Please refresh this page to check your
                                payment status. Do not submit another payment.
                            </p>
                        )}

                        {/* Return button */}
                        <a
                            href="/"
                            className="mt-8 flex h-12 w-full items-center justify-center rounded-lg bg-black text-sm font-medium text-white transition-colors hover:bg-neutral-800"
                        >
                            Return to homepage
                        </a>

                    </div>

                    {/* Footer */}
                    <footer className="mt-8 text-center">

                        <p className="text-sm font-semibold tracking-tight">
                            KXH Storage & Logistics
                        </p>

                        <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-neutral-400">

                            <svg
                                className="h-3.5 w-3.5"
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

                    </footer>

                </div>

            </main>

        </div>
    );
}