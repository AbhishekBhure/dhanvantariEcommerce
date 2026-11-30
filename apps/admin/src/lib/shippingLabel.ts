export type ShippingLabelData = {
  orderNumber: string;
  recipientName: string;
  addressLine1: string;
  addressLine2: string | null;
  city: string;
  state: string;
  pincode: string;
  country: string;
  phone: string;
  email: string | null;
  paymentMethod: string;
  total: number;
};

const LABEL_CUSTOMER_ID = "1540680972";

const sender = [
  "SHRI DHANVANTRI AYURVEDIC CENTRE",
  "NEAR MAHENDRAKAR CIRCLE",
  "D C MILL ROAD",
  "GADAG-582101",
  "Phone: 9741371963, 9902384584",
];

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;",
  })[character] ?? character);
}

export function buildShippingLabelHtml(
  order: ShippingLabelData,
  height: 75 | 150,
): string {
  const currency = new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(order.total);
  const addressLines = [
    order.addressLine1,
    order.addressLine2,
    `${order.city}, ${order.state} ${order.pincode}`,
    order.country,
  ].filter((line): line is string => Boolean(line?.trim()));
  const senderLines = sender.map((line) => `<div>${escapeHtml(line)}</div>`).join("");
  const recipientAddress = addressLines.map((line) => `<div>${escapeHtml(line)}</div>`).join("");
  const emailLine = order.email
    ? `<div class="contact">${escapeHtml(order.email)}</div>`
    : "";
  const codContent = order.paymentMethod === "COD"
    ? `<div class="payment-label">C.O.D.</div><div class="amount">${escapeHtml(currency)}</div><div class="due-label">Amount due on delivery</div>`
    : `<div class="payment-label">PAYMENT</div><div class="amount">${escapeHtml(order.paymentMethod)}</div>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Shipping label ${escapeHtml(order.orderNumber)}</title>
  <style>
    @page { size: 100mm ${height}mm; margin: 0; }
    * { box-sizing: border-box; }
    html, body { width: 100mm; height: ${height}mm; margin: 0; padding: 0; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111; }
    .label { width: 100mm; height: ${height}mm; padding: 4mm; display: flex; flex-direction: column; border: 0.3mm solid #111; }
    .topline { display: flex; justify-content: space-between; gap: 4mm; align-items: flex-start; }
    .to { min-width: 0; flex: 1; }
    .heading { margin-bottom: 1.5mm; font-size: ${height === 75 ? "11pt" : "15pt"}; font-weight: 800; letter-spacing: 0.4mm; }
    .recipient { margin-bottom: 1mm; font-size: ${height === 75 ? "10pt" : "14pt"}; font-weight: 800; text-transform: uppercase; }
    .address, .contact { font-size: ${height === 75 ? "8pt" : "11pt"}; line-height: 1.3; overflow-wrap: anywhere; }
    .contact { margin-top: 0.5mm; font-weight: 600; }
    .ids { margin-top: 2mm; display: flex; justify-content: space-between; gap: 3mm; font-size: ${height === 75 ? "7.5pt" : "10pt"}; font-weight: 700; }
    .ids > div { overflow-wrap: anywhere; }
    .separator { margin: 2.5mm 0; border-top: 0.3mm solid #111; }
    .bottom { display: flex; justify-content: space-between; align-items: flex-end; gap: 3mm; margin-top: auto; }
    .from { font-size: ${height === 75 ? "7pt" : "10pt"}; line-height: 1.35; font-weight: 600; }
    .from-title { margin-bottom: 1mm; font-size: ${height === 75 ? "9pt" : "12pt"}; font-weight: 800; }
    .payment { min-width: 27mm; text-align: right; }
    .payment-label { font-size: ${height === 75 ? "12pt" : "18pt"}; font-weight: 900; letter-spacing: 0.4mm; }
    .amount { margin-top: 1mm; font-size: ${height === 75 ? "14pt" : "22pt"}; font-weight: 900; white-space: nowrap; }
    .due-label { margin-top: 1mm; font-size: ${height === 75 ? "6.5pt" : "9pt"}; }
    @media screen {
      body { background: #e5e7eb; padding: 12px; }
      .label { background: white; margin: 0 auto; box-shadow: 0 2px 12px #0002; }
    }
  </style>
</head>
<body>
  <main class="label">
    <section class="to">
      <div class="topline">
        <div class="to">
          <div class="heading">TO</div>
          <div class="recipient">${escapeHtml(order.recipientName)}</div>
          <div class="address">${recipientAddress}</div>
          <div class="contact">Phone: ${escapeHtml(order.phone)}</div>
          ${emailLine}
        </div>
      </div>
      <div class="ids">
        <div>ORDER: ${escapeHtml(order.orderNumber)}</div>
        <div>CUSTOMER ID: ${LABEL_CUSTOMER_ID}</div>
      </div>
    </section>
    <div class="separator"></div>
    <footer class="bottom">
      <div class="from">
        <div class="from-title">FROM</div>
        ${senderLines}
      </div>
      <div class="payment">${codContent}</div>
    </footer>
  </main>
</body>
</html>`;
}
