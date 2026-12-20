"use server";

import Stripe from "stripe";
import { prisma } from "@/src/lib/prisma";
import { redirect } from "next/navigation";

import {
    verifyInvoicePaymentToken,
} from "@/app/lib/invoices/payment-url";

const stripe = new Stripe(
    process.env.STRIPE_SECRET_KEY!
);

export async function createInvoiceCheckout(
    invoiceId: string,
    token: string
): Promise<string> {

    if (!verifyInvoicePaymentToken(invoiceId, token)) {
        throw new Error("Invalid payment link");
    }

    const invoice = await prisma.invoice.findUnique({
        where: {
            id: invoiceId,
        },
        include: {
            customer: true,
        },
    });

    if (!invoice) {
        throw new Error("Invoice not found");
    }

    const successPath =
        `/invoice-payment/invoice/${encodeURIComponent(invoice.id)}` +
        `/success?token=${encodeURIComponent(token)}`;

    // Redirect invoices that are already paid.
    if (invoice.status === "PAID") {
        redirect(successPath);
    }

    // Prevent payment for void invoices.
    if (!["DRAFT", "SENT"].includes(invoice.status)) {
        throw new Error(
            "This invoice is no longer payable"
        );
    }

    if (invoice.totalMinor <= 0) {
        throw new Error("Invalid invoice amount");
    }

    const baseUrl =
        process.env.NEXT_PUBLIC_APP_URL;

    if (!baseUrl) {
        throw new Error("Application URL is missing");
    }

    // Reuse an existing Checkout Session.
    if (invoice.stripeCheckoutSessionId) {
        const existing =
            await stripe.checkout.sessions.retrieve(
                invoice.stripeCheckoutSessionId
            );

        // Verify the session belongs to this invoice.
        if (
            existing.metadata?.paymentType !== "MANUAL_INVOICE" ||
            existing.metadata?.invoiceId !== invoice.id ||
            existing.mode !== "payment" ||
            existing.amount_total !== invoice.totalMinor ||
            existing.currency !== "gbp"
        ) {
            throw new Error(
                "Existing checkout does not match invoice"
            );
        }

        // Payment already submitted.
        if (
            existing.status === "complete" ||
            existing.payment_status === "paid"
        ) {
            redirect(
                `${successPath}` +
                `&session_id=${encodeURIComponent(existing.id)}`
            );
        }

        // Reuse an active session.
        if (existing.status === "open") {
            if (!existing.client_secret) {
                throw new Error("Checkout is unavailable");
            }

            return existing.client_secret;
        }

        // Only expired sessions can be replaced.
        if (existing.status !== "expired") {
            throw new Error("Checkout is unavailable");
        }
    }

    const returnUrl =
        `${baseUrl.replace(/\/$/, "")}` +
        successPath +
        `&session_id={CHECKOUT_SESSION_ID}`;

    // Create a new Embedded Checkout Session.
    const session =
        await stripe.checkout.sessions.create(
            {
                ui_mode: "embedded",

                mode: "payment",

                redirect_on_completion: "always",

                payment_method_types: ["card"],

                customer_email:
                    invoice.customer.email || undefined,

                client_reference_id: invoice.id,

                line_items: [
                    {
                        price_data: {
                            currency: "gbp",

                            product_data: {
                                name:
                                    `Invoice ${invoice.invoiceNumber}`,

                                description:
                                    "KXH Storage & Logistics",
                            },

                            unit_amount: invoice.totalMinor,
                        },

                        quantity: 1,
                    },
                ],

                metadata: {
                    paymentType: "MANUAL_INVOICE",
                    invoiceId: invoice.id,
                    invoiceNumber: invoice.invoiceNumber,
                },

                payment_intent_data: {
                    metadata: {
                        paymentType: "MANUAL_INVOICE",
                        invoiceId: invoice.id,
                    },
                },

                return_url: returnUrl,
            },
            {
                idempotencyKey:
                    `manual-invoice-${invoice.id}-` +
                    `${invoice.updatedAt.getTime()}-` +
                    `${invoice.stripeCheckoutSessionId ?? "initial"}`,
            }
        );

    if (!session.client_secret) {
        throw new Error(
            "Unable to initialize checkout"
        );
    }

    // Save the Stripe Checkout Session ID.
    const updated = await prisma.invoice.updateMany({
        where: {
            id: invoice.id,

            status: {
                in: ["DRAFT", "SENT"],
            },

            updatedAt: invoice.updatedAt,

            stripeCheckoutSessionId:
                invoice.stripeCheckoutSessionId,
        },

        data: {
            stripeCheckoutSessionId: session.id,
        },
    });

    // Handle concurrent invoice updates.
    if (!updated.count) {
        const latest = await prisma.invoice.findUnique({
            where: {
                id: invoice.id,
            },
        });

        if (latest?.stripeCheckoutSessionId === session.id) {

            if (latest.status === "PAID") {
                redirect(
                    `${successPath}` +
                    `&session_id=${encodeURIComponent(session.id)}`
                );
            }

            if (
                ["DRAFT", "SENT"].includes(latest.status) &&
                latest.totalMinor === invoice.totalMinor
            ) {
                const currentSession =
                    await stripe.checkout.sessions.retrieve(
                        session.id
                    );

                if (
                    currentSession.status === "complete" ||
                    currentSession.payment_status === "paid"
                ) {
                    redirect(
                        `${successPath}` +
                        `&session_id=${encodeURIComponent(session.id)}`
                    );
                }

                if (
                    currentSession.status === "open" &&
                    currentSession.client_secret
                ) {
                    return currentSession.client_secret;
                }
            }

            throw new Error(
                "Checkout is no longer available"
            );
        }

        // Expire the unused session if it is still open.
        const unusedSession =
            await stripe.checkout.sessions.retrieve(
                session.id
            );

        if (unusedSession.status === "open") {
            await stripe.checkout.sessions.expire(
                session.id
            );
        }

        if (latest?.status === "PAID") {
            redirect(successPath);
        }

        throw new Error(
            "Invoice has changed. Please reload the page."
        );
    }

    return session.client_secret;
}