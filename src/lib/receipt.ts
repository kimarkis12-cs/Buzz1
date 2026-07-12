import jsPDF from 'jspdf';
import QRCode from 'qrcode';
import type { LocalSale } from './db';
import type { Business } from './supabase';
import { formatKES, formatDateTime } from './utils';

export async function generateReceiptPDF(sale: LocalSale, business: Business): Promise<void> {
  const doc = new jsPDF({ unit: 'mm', format: [80, 200 + sale.items.length * 8] });
  let y = 10;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(business.name, 40, y, { align: 'center' });
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (business.phone) { doc.text(`Tel: ${business.phone}`, 40, y, { align: 'center' }); y += 4; }
  if (business.paybill_till) { doc.text(`Paybill/Till: ${business.paybill_till}`, 40, y, { align: 'center' }); y += 4; }
  y += 2;

  doc.setLineDashPattern([1, 1], 0);
  doc.line(5, y, 75, y);
  y += 5;

  doc.text(`Receipt: ${sale.receipt_no}`, 5, y);
  y += 4;
  doc.text(`Date: ${formatDateTime(sale.created_at)}`, 5, y);
  y += 4;
  if (sale.customer_name) {
    doc.text(`Customer: ${sale.customer_name}`, 5, y);
    y += 4;
  }
  doc.text(`Payment: ${sale.payment_method.toUpperCase()}`, 5, y);
  y += 4;

  doc.line(5, y, 75, y);
  y += 5;

  doc.setFontSize(8);
  for (const item of sale.items) {
    doc.text(`${item.quantity}x ${item.product_name}`, 5, y);
    y += 4;
    doc.text(`${formatKES(item.unit_price_cents)} ea`, 5, y);
    doc.text(formatKES(item.line_total_cents), 75, y, { align: 'right' });
    y += 5;
  }

  doc.line(5, y, 75, y);
  y += 5;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('TOTAL', 5, y);
  doc.text(formatKES(sale.total_cents), 75, y, { align: 'right' });
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  if (sale.cash_cents > 0) { doc.text(`Cash: ${formatKES(sale.cash_cents)}`, 5, y); y += 4; }
  if (sale.mpesa_cents > 0) { doc.text(`M-Pesa: ${formatKES(sale.mpesa_cents)}`, 5, y); y += 4; }
  if (sale.change_cents > 0) { doc.text(`Change: ${formatKES(sale.change_cents)}`, 5, y); y += 4; }
  if (sale.debt_cents > 0) { doc.text(`Debt: ${formatKES(sale.debt_cents)}`, 5, y); y += 4; }

  y += 4;

  const qrData = JSON.stringify({
    r: sale.receipt_no,
    t: sale.total_cents,
    d: sale.created_at.slice(0, 10),
    b: business.id.slice(0, 8),
  });
  try {
    const qrDataUrl = await QRCode.toDataURL(qrData, { width: 120, margin: 1 });
    doc.addImage(qrDataUrl, 'PNG', 25, y, 30, 30);
    y += 34;
  } catch {
    // QR generation failed; skip
  }

  doc.setFontSize(7);
  doc.text('Thank you for shopping with us!', 40, y, { align: 'center' });
  y += 4;
  doc.text('Powered by BuzzNa D74', 40, y, { align: 'center' });

  doc.save(`${sale.receipt_no}.pdf`);
}

/**
 * Print receipt to a Bluetooth ESC/POS thermal printer via Web Bluetooth API.
 * Requires the browser to support Web Bluetooth (Chrome, Edge, Opera).
 */
export async function printBluetooth(sale: LocalSale, business: Business): Promise<boolean> {
  if (!navigator.bluetooth) {
    throw new Error('Bluetooth not supported on this browser. Use Chrome or Edge.');
  }

  const ESC = 0x1b;
  const GS = 0x1d;

  // Request connection to a thermal printer
  const device = await navigator.bluetooth.requestDevice({
    filters: [{ services: ['000018f0-0000-1000-8000-00805f9b34fb'] }],
    optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb', '00001101-0000-1000-8000-00805f9b34fb'],
  });

  const server = await device.gatt?.connect();
  if (!server) throw new Error('Failed to connect to printer');

  // Common thermal printer service/characteristic UUIDs
  const serviceUuid = '000018f0-0000-1000-8000-00805f9b34fb';
  const charUuid = '00002af1-0000-1000-8000-00805f9b34fb';

  let characteristic;
  try {
    const service = await server.getPrimaryService(serviceUuid);
    characteristic = await service.getCharacteristic(charUuid);
  } catch {
    // Fallback: try standard SPP service
    const service = await server.getPrimaryService('00001101-0000-1000-8000-00805f9b34fb');
    const chars = await service.getCharacteristics();
    characteristic = chars.find(c => c.properties.write) ?? chars[0];
  }

  if (!characteristic) throw new Error('No writable characteristic found on printer');

  const encoder = new TextEncoder();

  function send(data: Uint8Array): Promise<void> {
    return characteristic.writeValue(data);
  }

  function text(str: string): Uint8Array {
    return encoder.encode(str);
  }

  function cmd(...bytes: number[]): Uint8Array {
    return new Uint8Array(bytes);
  }

  // Initialize printer
  await send(cmd(ESC, 0x40));
  // Set to center alignment
  await send(cmd(ESC, 0x61, 0x01));

  // Header
  await send(text(`${business.name}\n`));
  await send(cmd(ESC, 0x21, 0x01)); // small font
  if (business.phone) await send(text(`Tel: ${business.phone}\n`));
  if (business.paybill_till) await send(text(`Paybill: ${business.paybill_till}\n`));
  await send(text(`${'─'.repeat(32)}\n`));

  // Receipt info
  await send(cmd(ESC, 0x61, 0x00)); // left align
  await send(text(`Receipt: ${sale.receipt_no}\n`));
  await send(text(`Date: ${formatDateTime(sale.created_at)}\n`));
  if (sale.customer_name) await send(text(`Customer: ${sale.customer_name}\n`));
  await send(text(`Payment: ${sale.payment_method.toUpperCase()}\n`));
  await send(text(`${'─'.repeat(32)}\n`));

  // Items
  for (const item of sale.items) {
    await send(text(`${item.quantity}x ${item.product_name}\n`));
    await send(text(`  ${formatKES(item.unit_price_cents)} ea`));
    await send(text(`  ${formatKES(item.line_total_cents)}\n`));
  }
  await send(text(`${'─'.repeat(32)}\n`));

  // Total
  await send(cmd(ESC, 0x21, 0x10)); // double height
  await send(text(`TOTAL: ${formatKES(sale.total_cents)}\n`));
  await send(cmd(ESC, 0x21, 0x00)); // normal

  if (sale.cash_cents > 0) await send(text(`Cash: ${formatKES(sale.cash_cents)}\n`));
  if (sale.mpesa_cents > 0) await send(text(`M-Pesa: ${formatKES(sale.mpesa_cents)}\n`));
  if (sale.change_cents > 0) await send(text(`Change: ${formatKES(sale.change_cents)}\n`));
  if (sale.debt_cents > 0) await send(text(`Debt: ${formatKES(sale.debt_cents)}\n`));

  await send(text(`${'─'.repeat(32)}\n`));
  await send(cmd(ESC, 0x61, 0x01)); // center
  await send(text('Thank you for shopping!\n'));
  await send(text('Powered by BuzzNa D74\n'));

  // Feed and cut
  await send(cmd(ESC, 0x64, 0x03)); // feed 3 lines
  await send(cmd(GS, 0x56, 0x00)); // partial cut

  device.gatt?.disconnect();
  return true;
}
