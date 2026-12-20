import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/src/lib/prisma";
import Stripe from "stripe";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {

});

export async function generateLineItems(order: any) {
    if (!order) return [];

    const settings = await prisma.adminSettings.findUnique({
        where: { id: "global_settings" },
    });

    const lineItems: Stripe.PaymentLinkCreateParams.LineItem[] = [];

    // --- Storage discount ---
    let storageDiscountMinor = 0;
    if (order.serviceType === "STORAGE" && order.storageDiscountTier) {
        const subtotal = order.items?.reduce(
            (sum: number, i: any) => sum + (i.lineTotalMinor ?? i.unitPriceMinor ?? 0),
            0
        ) ?? 0;
        storageDiscountMinor = Math.round(subtotal * (order.storageDiscountTier.percentOff / 100));
    }

    // --- General discount code ---
    let generalDiscountMinor = 0;
    let generalDiscountLabel = "";
    if (order.discountCode && order.discountCode.isActive) {
        const subtotalAfterStorage =
            order.items?.reduce(
                (sum: number, i: any) => sum + (i.lineTotalMinor ?? i.unitPriceMinor ?? 0),
                0
            ) ?? 0;
        generalDiscountMinor = Math.round(subtotalAfterStorage * (order.discountCode.percent / 100));
        generalDiscountLabel = `${order.discountCode.code} (${order.discountCode.percent}% off - £${(generalDiscountMinor / 100).toFixed(2)})`;
    }

    // --- Add order items with storage discount applied per item ---
    const subtotal = order.items?.reduce(
        (sum: number, i: any) => sum + (i.lineTotalMinor ?? i.unitPriceMinor ?? 0),
        0
    ) ?? 0;

    order.items?.forEach((item: any, index: any) => {
        let unitAmount = item.unitPriceMinor ?? item.lineTotalMinor ?? 0;
        let description = `Qty: ${item.quantity ?? 1}`;

        // Apply proportional storage discount
        if (order.serviceType === "STORAGE" && storageDiscountMinor > 0) {
            const proportion = unitAmount / subtotal;
            const itemDiscount = Math.round(storageDiscountMinor * proportion);
            unitAmount = Math.max(0, unitAmount - itemDiscount);

            description += ` | Storage Discount ${order.storageDiscountTier.percentOff}% (£${(itemDiscount / 100).toFixed(2)}) applied`;
        }

        if (index === 0) {
            lineItems.push({
                price_data: {
                    currency: "gbp",
                    product_data: {
                        name: 'Standard Processing',
                        description: 'Included at no extra charge',
                    },
                    unit_amount: 0,
                },
                quantity: 1,
            });
        }
        lineItems.push({
            price_data: {
                currency: "gbp",
                product_data: {
                    name: item.name,
                    description,
                },
                unit_amount: unitAmount,
            },
            quantity: item.quantity ?? 1,
        });
    });

    // --- Moving package ---
    if (order.movingPackage && order.serviceType === "MOVING") {
        lineItems.push({
            price_data: {
                currency: "gbp",
                product_data: {
                    name: order.movingPackage.name || "Moving Package",
                    description: "Moving package",
                },
                unit_amount: order.movingPackage.prices[0]?.priceMinor ?? 0,
            },
            quantity: 1,
        });
    }

    // --- Distance cost if MOVING ---
    if (order.serviceType === "MOVING" && order.distanceMiles) {
        lineItems.push({
            price_data: {
                currency: "gbp",
                product_data: {
                    name: `Distance (${order.distanceMiles} mile${order.distanceMiles === 1 ? "" : "s"})`,
                    description: `Calculated at £${((settings?.movingPricePerMileMinor ?? 58) / 100).toFixed(2)} per mile`,
                },
                unit_amount: Math.round((order.distanceMiles ?? 1) * (settings?.movingPricePerMileMinor ?? 58)),
            },
            quantity: 1,
        });
    }

    // --- General discount code as a separate negative line item ---
    if (generalDiscountMinor > 0) {
        lineItems.push({
            price_data: {
                currency: "gbp",
                product_data: {
                    name: `Discount Code Applied: ${order.discountCode.code}`,
                    description: generalDiscountLabel,
                },
                unit_amount: -generalDiscountMinor, // negative for discount
            },
            quantity: 1,
        });
    }

    return lineItems;
}
export async function POST(req: NextRequest) {
    try {
        const { orderId } = await req.json();

        if (!orderId) {
            return NextResponse.json({ error: "Missing orderId" }, { status: 400 });
        }

        const order = await prisma.order.findUnique({
            where: { id: orderId }, include: {
                customer: true,
                addresses: true,
                items: true,
                movingPackage: { include: { prices: true } },
                storageDiscountTier: true,
                timeSlot: true,
            }
        });

        if (!order) {
            return NextResponse.json({ error: "Order not found" }, { status: 404 });
        }


        const lineItems = await generateLineItems(order);

        // Create Stripe Payment Link
        const paymentLink = await stripe.paymentLinks.create({
            line_items: lineItems,
            metadata: { orderId: order.id, orderNumber: order.orderNumber },
        });

        // Save the link in DB
        await prisma.order.update({
            where: { id: order.id },
            data: { paymentLink: paymentLink.url },
        });

        return NextResponse.json({ url: paymentLink.url });
    } catch (err: any) {
        console.error(err);
        return NextResponse.json({ error: err.message || "Failed to create payment link" }, { status: 500 });
    }
}