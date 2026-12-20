import {
    PDFDocument,
    PDFString,
    StandardFonts,
    rgb,
    type PDFPage,
} from "pdf-lib";

import { invoicePdf } from "./pdf";
import { money } from "./config";

type FullInvoice = Parameters<typeof invoicePdf>[0];

export async function invoicePdfWithPayment(
    invoice: FullInvoice,
    paymentUrl: string
): Promise<Uint8Array> {

    // Generate original invoice PDF.
    const bytes = await invoicePdf(invoice);

    if (
        !["DRAFT", "SENT"].includes(invoice.status) ||
        invoice.totalMinor <= 0
    ) {
        return bytes;
    }

    // Validate payment URL.
    const url = new URL(paymentUrl);

    const isLocalhost =
        url.hostname === "localhost" &&
        url.protocol === "http:";

    if (url.protocol !== "https:" && !isLocalhost) {
        throw new Error("Invalid payment URL");
    }

    const pdf = await PDFDocument.load(bytes);

    const pages = pdf.getPages();
    const firstPage = pages[0];
    const lastPage = pages[pages.length - 1];

    const boldFont = await pdf.embedFont(
        StandardFonts.HelveticaBold
    );

    const regularFont = await pdf.embedFont(
        StandardFonts.Helvetica
    );

    const black = rgb(0, 0, 0);
    const white = rgb(1, 1, 1);
    const gray = rgb(0.4, 0.4, 0.4);

    const amount = money(invoice.totalMinor);
    const label = `PAY ONLINE - ${amount}`;

    function drawPaymentButton(
        page: PDFPage,
        options: {
            x: number;
            y: number;
            width: number;
            height: number;
            fontSize: number;
        }
    ) {
        const { x, y, width, height } = options;

        // Automatically adjust font size for large amounts.
        const fontSize = Math.min(
            options.fontSize,
            (width - 60) /
                boldFont.widthOfTextAtSize(label, 1)
        );

        const textWidth =
            boldFont.widthOfTextAtSize(label, fontSize);

        const textHeight =
            boldFont.heightAtSize(fontSize, {
                descender: false,
            });

        // Black button background.
        page.drawRectangle({
            x,
            y,
            width,
            height,
            color: black,
        });

        // Center button text.
        page.drawText(label, {
            x: x + (width - 30 - textWidth) / 2,
            y: y + (height - textHeight) / 2,
            size: fontSize,
            font: boldFont,
            color: white,
        });

        // Arrow icon.
        const arrowX = x + width - 22;
        const arrowY = y + height / 2;

        page.drawLine({
            start: { x: arrowX - 7, y: arrowY },
            end: { x: arrowX + 5, y: arrowY },
            thickness: 1.5,
            color: white,
        });

        page.drawLine({
            start: { x: arrowX, y: arrowY + 5 },
            end: { x: arrowX + 5, y: arrowY },
            thickness: 1.5,
            color: white,
        });

        page.drawLine({
            start: { x: arrowX, y: arrowY - 5 },
            end: { x: arrowX + 5, y: arrowY },
            thickness: 1.5,
            color: white,
        });

        // Make the entire button clickable.
        const annotation = pdf.context.obj({
            Type: "Annot",
            Subtype: "Link",

            Rect: [
                x,
                y,
                x + width,
                y + height,
            ],

            Border: [0, 0, 0],

            A: {
                Type: "Action",
                S: "URI",
                URI: PDFString.of(url.href),
            },
        });

        page.node.addAnnot(
            pdf.context.register(annotation)
        );
    }

    // ==========================================
    // TOP PAYMENT BUTTON - FIRST PAGE
    // ==========================================

    const {
        width: firstPageWidth,
        height: firstPageHeight,
    } = firstPage.getSize();

    const margin = 45;
    const topButtonWidth = 205;
    const topButtonHeight = 30;

    // Position below the invoice number.
    drawPaymentButton(firstPage, {
        x: firstPageWidth - topButtonWidth - margin,
        y: firstPageHeight - 116,
        width: topButtonWidth,
        height: topButtonHeight,
        fontSize: 11,
    });

    // ==========================================
    // BOTTOM PAYMENT BUTTON - LAST PAGE
    // ==========================================

    const { width: lastPageWidth } =
        lastPage.getSize();

    const bottomButtonWidth =
        lastPageWidth - margin * 2;

    const bottomButtonHeight = 38;

    // Position above the existing footer.
    drawPaymentButton(lastPage, {
        x: margin,
        y: 70,
        width: bottomButtonWidth,
        height: bottomButtonHeight,
        fontSize: 14,
    });

    // ==========================================
    // SECURE PAYMENT CAPTION
    // ==========================================

    const caption =
        "Click the button to pay securely online via Stripe";

    const captionSize = 8;

    const captionWidth =
        regularFont.widthOfTextAtSize(
            caption,
            captionSize
        );

    lastPage.drawText(caption, {
        x: (lastPageWidth - captionWidth) / 2,
        y: 58,
        size: captionSize,
        font: regularFont,
        color: gray,
    });

    return pdf.save();
}