import "server-only";

import type Stripe from "stripe";

import { prisma } from "@/src/lib/prisma";

export async function handleInvoicePayment(
    event: Stripe.Event
): Promise<boolean> {

    console.log("[MANUAL_INVOICE] Event received", {
        eventId: event.id,
        eventType: event.type,
    });

    if (
        event.type !== "checkout.session.completed" &&
        event.type !== "checkout.session.async_payment_succeeded"
    ) {
        return false;
    }

    return confirmInvoicePayment(event.data.object);
}

export async function confirmInvoicePayment(
    session: Stripe.Checkout.Session
): Promise<boolean> {

    console.log("[MANUAL_INVOICE] Checkout details", {
        sessionId: session.id,
        paymentType: session.metadata?.paymentType,
        invoiceId: session.metadata?.invoiceId,
        paymentStatus: session.payment_status,
        sessionStatus: session.status,
        amount: session.amount_total,
        currency: session.currency,
    });

    if (
        session.metadata?.paymentType !== "MANUAL_INVOICE"
    ) {
        return false;
    }

    const invoiceId = session.metadata?.invoiceId;

    if (!invoiceId) {
        throw new Error("Missing invoice ID");
    }

    if (session.payment_status !== "paid") {
        console.log("[MANUAL_INVOICE] Payment not yet paid");

        return true;
    }

    const paymentIntentId =
        typeof session.payment_intent === "string"
            ? session.payment_intent
            : session.payment_intent?.id;

    if (!paymentIntentId) {
        throw new Error("Missing payment intent");
    }

    const invoice = await prisma.invoice.findUnique({
        where: {
            id: invoiceId,
        },
    });

    if (!invoice) {
        throw new Error("Invoice not found");
    }

    console.log("[MANUAL_INVOICE] Database invoice", {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        status: invoice.status,
        totalMinor: invoice.totalMinor,
        stripeCheckoutSessionId:
            invoice.stripeCheckoutSessionId,
    });

    // Prevent duplicate processing.
    if (
        invoice.status === "PAID" &&
        invoice.stripePaymentIntentId === paymentIntentId
    ) {
        console.log("[MANUAL_INVOICE] Already processed");

        return true;
    }

    // Verify payment mode.
    if (session.mode !== "payment") {
        throw new Error("Invalid checkout payment mode");
    }

    // Verify payment amount.
    if (
        session.amount_total === null ||
        session.amount_total !== invoice.totalMinor
    ) {
        console.error("[MANUAL_INVOICE] Amount mismatch", {
            expected: invoice.totalMinor,
            received: session.amount_total,
        });

        throw new Error("Invoice payment amount mismatch");
    }

    // Verify currency.
    if (session.currency !== "gbp") {
        throw new Error("Invalid invoice payment currency");
    }

    // Verify Checkout Session.
    if (
        session.id !== invoice.stripeCheckoutSessionId
    ) {
        console.error("[MANUAL_INVOICE] Session mismatch", {
            expected: invoice.stripeCheckoutSessionId,
            received: session.id,
        });

        throw new Error("Invoice checkout session mismatch");
    }

    // Mark invoice as paid.
    const result = await prisma.invoice.updateMany({
        where: {
            id: invoiceId,

            status: {
                in: ["DRAFT", "SENT"],
            },

            totalMinor: session.amount_total,

            stripeCheckoutSessionId: session.id,
        },

        data: {
            status: "PAID",

            paidAt: new Date(),

            stripePaymentIntentId: paymentIntentId,
        },
    });

    if (!result.count) {
        const latest = await prisma.invoice.findUnique({
            where: {
                id: invoiceId,
            },
        });

        if (
            latest?.status === "PAID" &&
            latest.stripePaymentIntentId === paymentIntentId
        ) {
            return true;
        }

        console.error(
            "[MANUAL_INVOICE] Database update failed",
            {
                invoiceId,
                status: latest?.status,
            }
        );

        throw new Error(
            "Invoice requires payment reconciliation"
        );
    }

    console.log("[MANUAL_INVOICE] Payment successful", {
        invoiceNumber: invoice.invoiceNumber,
        paymentIntentId,
        status: "PAID",
    });

    return true;
}