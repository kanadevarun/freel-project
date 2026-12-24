import { describe, it, expect, beforeEach } from 'vitest';
import api from '../../services/api';
import quotationService from '../../services/quotationService';
import { rfqService } from '../../services/rfqService';

describe('LogisticsHQ End-to-End Golden Path Business Workflow Audit', () => {
  const CONSORTIUM_CUSTOMER = {
    id: 901,
    name: 'Apex Global Logistics Corp',
    contact_name: 'Sarah Jenkins',
    email: 'sarah.jenkins@apexgl.com',
  };

  const LANE = {
    origin: 'Nhava Sheva (INNSA)',
    origin_code: 'INNSA',
    destination: 'Rotterdam (NLRTM)',
    destination_code: 'NLRTM',
  };

  beforeEach(() => {
    if (typeof localStorage !== 'undefined' && typeof localStorage.clear === 'function') {
      localStorage.clear();
    }
    // This walk-through runs against the demo workspace. Being signed out no
    // longer means demo mode, so start a demo session the way the demo
    // sign-in does.
    localStorage.setItem('freel_access_token', 'test-token');
  });

  it('executes full 15-step business workflow maintaining data integrity, lineage, and idempotency', async () => {
    // ══════════════════════════════════════════════════════════════════════════
    // Step 1: Customer Enquiry / Lead
    // ══════════════════════════════════════════════════════════════════════════
    const leadPayload = {
      company_name: CONSORTIUM_CUSTOMER.name,
      contact_name: CONSORTIUM_CUSTOMER.contact_name,
      email: CONSORTIUM_CUSTOMER.email,
      phone: '+91-22-68901234',
      origin: LANE.origin,
      destination: LANE.destination,
      status: 'QUALIFIED',
      source: 'DIRECT_CUSTOMER_PORTAL',
      cargo_details: '2x40HC Automotive Gearbox Components',
    };

    const leadRes = await api.post('/api/v1/leads', leadPayload);
    const lead = leadRes.data || leadRes;
    expect(lead).toBeDefined();
    expect(lead.id).toBeDefined();
    expect(lead.company_name).toBe(CONSORTIUM_CUSTOMER.name);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 2: RFQ Creation Linked to Lead
    // ══════════════════════════════════════════════════════════════════════════
    const rfqPayload = {
      lead_id: lead.id,
      customer_id: CONSORTIUM_CUSTOMER.id,
      customer_name: CONSORTIUM_CUSTOMER.name,
      origin: LANE.origin,
      origin_code: LANE.origin_code,
      destination: LANE.destination,
      destination_code: LANE.destination_code,
      transport_mode: 'OCEAN_FCL',
      equipment_type: '40HC',
      quantity: 2,
      weight_kg: 32000,
      volume_cbm: 56,
      commodity: 'Automotive Transmission Assemblies',
      incoterms: 'FOB',
    };

    const rfqRes = await rfqService.createRFQ(rfqPayload);
    const rfq = rfqRes.data || rfqRes;
    expect(rfq).toBeDefined();
    expect(rfq.rfq_number).toMatch(/RFQ-2026-DEV-/);
    expect(rfq.lead_id).toBe(lead.id);
    expect(rfq.customer_id).toBe(CONSORTIUM_CUSTOMER.id);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 3: Freight Quotation Preparation with Line Charges & Commercial Terms
    // ══════════════════════════════════════════════════════════════════════════
    const quotePayload = {
      rfq_id: rfq.id,
      rfq_number: rfq.rfq_number,
      customer_id: CONSORTIUM_CUSTOMER.id,
      customer_name: CONSORTIUM_CUSTOMER.name,
      origin: LANE.origin,
      destination: LANE.destination,
      carrier_name: 'Maersk Line',
      carrier_scac: 'MAEU',
      currency: 'USD',
      charges: [
        { charge_category: 'FREIGHT', charge_code: 'BAS', charge_name: 'Base Ocean Freight', calculation_basis: 'PER_CONTAINER', quantity: 2, unit_price: 1100.0, cost_amount: 850.0, total_amount: 2200.0 },
        { charge_category: 'ORIGIN_TERMINAL', charge_code: 'OTHC', charge_name: 'Origin THC', calculation_basis: 'PER_CONTAINER', quantity: 2, unit_price: 180.0, cost_amount: 140.0, total_amount: 360.0 },
        { charge_category: 'DESTINATION_TERMINAL', charge_code: 'DTHC', charge_name: 'Destination THC', calculation_basis: 'PER_CONTAINER', quantity: 2, unit_price: 145.0, cost_amount: 110.0, total_amount: 290.0 },
      ],
      payment_terms: 'PREPAID',
      commercial_terms: 'Detention free time: 14 days destination demurrage/detention. Bunker adjustment factor included.',
    };

    const quoteRes = await quotationService.createQuotation(quotePayload);
    const quote = quoteRes.data || quoteRes;
    expect(quote).toBeDefined();
    expect(quote.quotation_number).toMatch(/QT-2026-DEV-/);
    expect(quote.rfq_id).toBe(rfq.id);
    expect(quote.total_amount).toBe(2850.0);
    expect(quote.gross_margin_pct).toBeGreaterThan(0);
    expect(quote.status).toBe('DRAFT');

    // A draft is reviewed and approved before it can go to the customer.
    await quotationService.submitForReview(quote.id);
    await quotationService.approveQuotation(quote.id);

    // Send quotation
    await quotationService.sendQuotation(quote.id);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 4: Customer Acceptance & Conversion Readiness Check
    // ══════════════════════════════════════════════════════════════════════════
    // Direct conversion before acceptance must be rejected
    await expect(
      quotationService.convertToBooking(quote.id, { carrier_name: 'Maersk Line' })
    ).rejects.toMatchObject({
      message: expect.stringContaining('Quotation must be in ACCEPTED status'),
    });

    // Accept quote
    const acceptRes = await quotationService.acceptQuotation(quote.id, {
      accepted_by: CONSORTIUM_CUSTOMER.contact_name,
      comments: 'All terms, demurrage terms, and validity approved.',
    });
    // The server replies { quotation, pricing, activity, ... }.
    const acceptBody = acceptRes.data || acceptRes;
    const acceptedQuote = acceptBody.quotation || acceptBody;
    expect(acceptedQuote.status).toBe('ACCEPTED');
    expect(acceptedQuote.accepted_at).toBeDefined();

    // Verify conversion readiness preview
    const previewRes = await quotationService.getConversionPreview(quote.id);
    const preview = previewRes.data || previewRes;
    expect(preview.can_convert).toBe(true);
    expect(preview.ready_status).toBe('READY');

    // ══════════════════════════════════════════════════════════════════════════
    // Step 5 & 6: Carrier Rate Selection, Booking Handover & Confirmation
    // ══════════════════════════════════════════════════════════════════════════
    const handoverPayload = {
      carrier_name: 'Maersk Line',
      carrier_scac: 'MAEU',
      vessel_name: 'MAERSK MC-KINNEY MOLLER',
      voyage_number: '2609E',
      etd: '2026-11-05T08:00:00Z',
      eta: '2026-11-23T18:00:00Z',
      container_count: 2,
      create_shipment_immediately: true,
    };

    const conversionRes = await quotationService.convertToBooking(quote.id, handoverPayload);
    expect(conversionRes.success).toBe(true);
    const booking = conversionRes.booking || conversionRes.data?.booking;
    expect(booking).toBeDefined();
    expect(booking.booking_number).toMatch(/BK-2026-DEV-/);
    expect(booking.quote_id).toBe(quote.id);
    expect(booking.rfq_id).toBe(rfq.id);
    expect(booking.customer_id).toBe(CONSORTIUM_CUSTOMER.id);
    expect(booking.status).toBe('CONFIRMED');
    // Ensure mock carrier reference is explicitly labelled
    expect(booking.carrier_booking_reference).toMatch(/CAR-MOCK-/);

    // Idempotency check: Converting the same quote again must return existing booking
    const duplicateConversion = await quotationService.convertToBooking(quote.id, handoverPayload);
    expect(duplicateConversion.success).toBe(true);
    expect(duplicateConversion.already_converted).toBe(true);
    expect((duplicateConversion.booking || duplicateConversion.data?.booking).id).toBe(booking.id);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 7: Shipment Creation and Container Allocation
    // ══════════════════════════════════════════════════════════════════════════
    const shipment = conversionRes.shipment || conversionRes.data?.shipment;
    expect(shipment).toBeDefined();
    expect(shipment.shipment_number).toMatch(/SH-2026-DEV-/);
    expect(shipment.booking_id).toBe(booking.id);
    expect(shipment.source_quotation_id).toBe(quote.id);
    expect(shipment.customer_id).toBe(CONSORTIUM_CUSTOMER.id);
    expect(shipment.container_numbers).toHaveLength(2);
    expect(shipment.container_numbers).toContain('MSKU9082341');
    expect(shipment.container_numbers).toContain('MSKU9082342');
    expect(shipment.status).toBe('BOOKED');
    expect(shipment.closure_status).toBe('ACTIVE');

    // Verify booking idempotency: POST /api/v1/bookings/:id/shipments returns existing shipment
    const duplicateShipmentRes = await api.post(`/api/v1/bookings/${booking.id}/shipments`, {});
    expect(duplicateShipmentRes.success).toBe(true);
    expect(duplicateShipmentRes.already_converted).toBe(true);
    expect((duplicateShipmentRes.data || duplicateShipmentRes).id).toBe(shipment.id);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 8: Shipping Instructions (SI) Linkage
    // ══════════════════════════════════════════════════════════════════════════
    const siPayload = {
      doc_type: 'SHIPPING_INSTRUCTIONS',
      shipment_id: shipment.id,
      booking_id: booking.id,
      booking_number: booking.booking_number,
      customer_id: CONSORTIUM_CUSTOMER.id,
      shipper_name: CONSORTIUM_CUSTOMER.name,
      consignee_name: 'Rotterdam EuroTerminal B.V.',
      notify_party: 'Rotterdam EuroTerminal B.V.',
      cargo_description: 'Automotive Transmission Assemblies',
      gross_weight_kg: 32000,
      measurement_cbm: 56,
      container_references: shipment.container_numbers,
    };

    const siRes = await api.post('/api/v1/documents/shipping-instructions', siPayload);
    expect(siRes.success).toBe(true);
    const siDoc = siRes.document || siRes.data;
    expect(siDoc.doc_type).toBe('SHIPPING_INSTRUCTIONS');
    expect(siDoc.shipment_id).toBe(shipment.id);
    expect(siDoc.booking_id).toBe(booking.id);

    // Re-saving SI should update existing record (idempotency)
    const updatedSiRes = await api.post('/api/v1/documents/shipping-instructions', {
      ...siPayload,
      cargo_description: 'Automotive Transmission Assemblies & Spare Gear Sets',
    });
    expect(updatedSiRes.success).toBe(true);
    expect(updatedSiRes.updated_existing).toBe(true);
    expect((updatedSiRes.document || updatedSiRes.data).id).toBe(siDoc.id);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 9: House Bill of Lading (HBL) & CMA CGM / Carrier MBL RBAC Enforcement
    // ══════════════════════════════════════════════════════════════════════════
    const hblPayload = {
      doc_type: 'HBL',
      document_number: 'HBL-2026-DEV-901',
      shipment_id: shipment.id,
      booking_id: booking.id,
      customer_id: CONSORTIUM_CUSTOMER.id,
      shipper_name: CONSORTIUM_CUSTOMER.name,
      consignee_name: 'Rotterdam EuroTerminal B.V.',
      port_of_loading: LANE.origin,
      port_of_discharge: LANE.destination,
      vessel_name: booking.vessel_name,
      voyage_number: booking.voyage_number,
      mbl_reference: 'MBL-MAEU-98210452',
      container_numbers: shipment.container_numbers,
      total_packages: '48 Wooden Crates',
      gross_weight_kg: 32000,
    };

    const hblRes = await api.post('/api/v1/documents/hbl', hblPayload);
    expect(hblRes.success).toBe(true);
    const hblDoc = hblRes.document || hblRes.data;
    expect(hblDoc.doc_type).toBe('HBL');
    expect(hblDoc.document_number).toBe('HBL-2026-DEV-901');

    // Test CMA CGM & Carrier MBL access restrictions under RBAC
    const mblDocPayload = {
      doc_type: 'MBL',
      title: 'Carrier Master Bill of Lading (CMA CGM Service)',
      document_number: 'MBL-CMDU-009214',
      shipment_id: shipment.id,
      booking_id: booking.id,
    };
    const mblCreateRes = await api.post('/api/v1/documents', mblDocPayload);
    const mblDoc = mblCreateRes.data || mblCreateRes.document;

    // Verify non-internal role (CUSTOMER / SHIPPER) is blocked with 403 RESTRICTED_ACCESS
    await expect(
      api.get(`/api/v1/documents/${mblDoc.id}/download`, {
        headers: { 'X-User-Role': 'CUSTOMER' },
      })
    ).rejects.toMatchObject({
      status: 403,
      code: 'RESTRICTED_ACCESS',
    });

    // ══════════════════════════════════════════════════════════════════════════
    // Step 10: Shipment Tracking & Milestone Updates (Estimated vs Actual)
    // ══════════════════════════════════════════════════════════════════════════
    // Milestone 1 (BOOKED) is already completed upon handover
    const milestonesInitial = await api.get(`/api/v1/shipments/${shipment.id}/milestones`);
    const mList = milestonesInitial.data || milestonesInitial;
    expect(mList[0].milestone_code).toBe('BOOKED');
    expect(mList[0].status).toBe('COMPLETED');
    expect(mList[0].actual_date).toBeDefined();

    // Advance Milestone 2: DEPARTED (Vessel departure from origin port)
    const departureDate = '2026-11-05T08:30:00Z';
    const departRes = await api.post(`/api/v1/shipments/${shipment.id}/milestones/DEPARTED`, {
      status: 'COMPLETED',
      actual_date: departureDate,
    });
    // api.js unwraps { success, data }, so this is the milestone itself.
    const departed = departRes.data || departRes;
    expect(departed.status).toBe('COMPLETED');
    expect(departed.actual_date).toBe(departureDate);

    // Verify shipment transitioned to IN_TRANSIT
    const shpAfterDepart = await api.get(`/api/v1/shipments/${shipment.id}`);
    expect((shpAfterDepart.data || shpAfterDepart).status).toBe('IN_TRANSIT');

    // Advance Milestone 4: ARRIVED (Vessel berth at Rotterdam)
    const arrivalDate = '2026-11-23T14:00:00Z';
    const arriveRes = await api.post(`/api/v1/shipments/${shipment.id}/milestones/ARRIVED`, {
      status: 'COMPLETED',
      actual_date: arrivalDate,
    });
    expect((arriveRes.data || arriveRes).status).toBe('COMPLETED');

    const shpAfterArrive = await api.get(`/api/v1/shipments/${shipment.id}`);
    expect((shpAfterArrive.data || shpAfterArrive).status).toBe('ARRIVED');

    // ══════════════════════════════════════════════════════════════════════════
    // Step 11: Arrival Notice Generation
    // ══════════════════════════════════════════════════════════════════════════
    const anPayload = {
      doc_type: 'ARRIVAL_NOTICE',
      shipment_id: shipment.id,
      shipment_number: shipment.shipment_number,
      booking_id: booking.id,
      customer_id: CONSORTIUM_CUSTOMER.id,
      consignee_name: 'Rotterdam EuroTerminal B.V.',
      notify_party_name: 'Rotterdam EuroTerminal B.V.',
      destination_port: LANE.destination,
      vessel_name: booking.vessel_name,
      voyage_number: booking.voyage_number,
      eta: arrivalDate,
      containers: shipment.container_numbers,
      charges_summary: [
        { charge_name: 'Ocean Freight & Port Surcharges', amount: 2850.0, currency: 'USD' },
      ],
    };

    const anRes = await api.post('/api/v1/documents/arrival-notice', anPayload);
    expect(anRes.success).toBe(true);
    const anDoc = anRes.document || anRes.data;
    expect(anDoc.doc_type).toBe('ARRIVAL_NOTICE');
    expect(anDoc.shipment_id).toBe(shipment.id);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 12: Delivery Order & Final Cargo Release
    // ══════════════════════════════════════════════════════════════════════════
    const doPayload = {
      doc_type: 'DELIVERY_ORDER',
      shipment_id: shipment.id,
      booking_id: booking.id,
      customer_id: CONSORTIUM_CUSTOMER.id,
      release_terminal: 'Rotterdam APM Terminals Maasvlakte II',
      release_pin_code: 'REL-99238',
      customs_release_status: 'CLEARED',
      authorized_trucker: 'De Rijke Logistics B.V.',
      container_numbers: shipment.container_numbers,
    };

    const doRes = await api.post('/api/v1/documents/delivery-order', doPayload);
    expect(doRes.success).toBe(true);
    const doDoc = doRes.document || doRes.data;
    expect(doDoc.doc_type).toBe('DELIVERY_ORDER');
    expect(doDoc.shipment_id).toBe(shipment.id);

    // Complete Milestone 5: DELIVERED
    const deliveryDate = '2026-11-25T11:00:00Z';
    await api.post(`/api/v1/shipments/${shipment.id}/milestones/DELIVERED`, {
      status: 'COMPLETED',
      actual_date: deliveryDate,
    });

    const shpAfterDelivered = await api.get(`/api/v1/shipments/${shipment.id}`);
    const finalShp = shpAfterDelivered.data || shpAfterDelivered;
    expect(finalShp.status).toBe('DELIVERED');
    expect(finalShp.closure_status).toBe('READY_FOR_CLOSURE');

    // ══════════════════════════════════════════════════════════════════════════
    // Step 13: Freight Invoice Generation & Lineage Linkage
    // ══════════════════════════════════════════════════════════════════════════
    const invoicePayload = {
      shipment_id: shipment.id,
      shipment_number: shipment.shipment_number,
      booking_id: booking.id,
      booking_number: booking.booking_number,
      quotation_id: quote.id,
      customer_id: CONSORTIUM_CUSTOMER.id,
      customer_name: CONSORTIUM_CUSTOMER.name,
      currency: 'USD',
      line_items: [
        { description: 'Base Ocean Freight (2x40HC FCL)', unit_price: 1100.0, quantity: 2 },
        { description: 'Origin Terminal Handling Charges (OTHC)', unit_price: 180.0, quantity: 2 },
        { description: 'Destination Terminal Handling Charges (DTHC)', unit_price: 145.0, quantity: 2 },
      ],
      status: 'Issued',
    };

    const invRes = await api.post('/api/v1/invoices', invoicePayload);
    expect(invRes.success).toBe(true);
    const invoice = invRes.data || invRes;
    expect(invoice.invoice_number).toMatch(/INV-2026-/);
    expect(invoice.shipment_id).toBe(shipment.id);
    expect(invoice.booking_id).toBe(booking.id);
    expect(invoice.quotation_id).toBe(quote.id);
    expect(invoice.customer_id).toBe(CONSORTIUM_CUSTOMER.id);
    expect(invoice.total_amount).toBe(2850.0);
    expect(invoice.balance_due).toBe(2850.0);
    expect(invoice.payment_status).toBe('UNPAID');

    // Idempotency: Attempting to generate a duplicate invoice for this shipment returns the existing one
    const duplicateInvRes = await api.post('/api/v1/invoices', invoicePayload);
    expect(duplicateInvRes.success).toBe(true);
    expect(duplicateInvRes.already_exists).toBe(true);
    expect((duplicateInvRes.data || duplicateInvRes).id).toBe(invoice.id);

    // Status Integrity: Modifying financial line items on an ISSUED invoice is blocked
    await expect(
      api.put(`/api/v1/invoices/${invoice.id}`, {
        subtotal: 1000.0,
        total_amount: 1000.0,
        line_items: [{ description: 'Tampered amount', unit_price: 1000.0, quantity: 1 }],
      })
    ).rejects.toMatchObject({
      code: 'IMMUTABLE_RECORD',
    });

    // ══════════════════════════════════════════════════════════════════════════
    // Step 14: Credit Note & Debit Note Adjustments with Audit Trail
    // ══════════════════════════════════════════════════════════════════════════
    // Customer approved volume rebate: Credit Note of $150.00
    const cnPayload = {
      invoice_id: invoice.id,
      reference_invoice: invoice.invoice_number,
      shipment_id: shipment.id,
      shipment_reference: shipment.shipment_number,
      customer_id: CONSORTIUM_CUSTOMER.id,
      customer_name: CONSORTIUM_CUSTOMER.name,
      amount: 150.0,
      total_amount: 150.0,
      currency: 'USD',
      status: 'ISSUED',
      reason_for_credit: 'Quarterly Volume Rebate Credit',
      adjustment_explanation: 'Approved customer commercial rebate per master ocean service agreement.',
    };

    const cnRes = await api.post('/api/v1/credit-notes', cnPayload);
    expect(cnRes.success).toBe(true);
    const creditNote = cnRes.credit_note || cnRes.data;
    expect(creditNote.credit_note_number).toMatch(/CN-2026-/);
    expect(creditNote.invoice_id).toBe(invoice.id);
    expect(creditNote.shipment_id).toBe(shipment.id);
    expect(creditNote.total_amount).toBe(150.0);

    // Issued Credit Notes cannot be altered without voiding
    await expect(
      api.put(`/api/v1/credit-notes/${creditNote.id}`, { amount: 500.0 })
    ).rejects.toMatchObject({
      code: 'IMMUTABLE_RECORD',
    });

    // Optional Debit Note for unexpected port storage fee ($80.00)
    const dnPayload = {
      invoice_id: invoice.id,
      invoice_number: invoice.invoice_number,
      shipment_id: shipment.id,
      shipment_number: shipment.shipment_number,
      customer_id: CONSORTIUM_CUSTOMER.id,
      customer_name: CONSORTIUM_CUSTOMER.name,
      reason: 'Extra Terminal Plug-in Service Charge',
      issue_immediately: true,
      line_items: [
        { description: 'Extra Terminal Reefer / Plug-in Monitoring', quantity: 1, unit_price: 80.0 },
      ],
    };

    const dnRes = await api.post('/api/v1/debit-notes', dnPayload);
    expect(dnRes.success).toBe(true);
    const debitNote = dnRes.data || dnRes;
    expect(debitNote.debit_note_number).toMatch(/DN-2026-/);
    expect(debitNote.total_amount).toBe(80.0);

    // ══════════════════════════════════════════════════════════════════════════
    // Step 15: Payment and Settlement Tracking
    // ══════════════════════════════════════════════════════════════════════════
    // Customer settles net balance via Wire Transfer ($2,850 - $150 credit note = $2,700)
    const settlementAmount = 2700.0;
    const paymentRes = await api.post(`/api/v1/invoices/${invoice.id}/payments`, {
      amount: settlementAmount,
      payment_method: 'Wire Transfer',
      payment_ref: 'WT-MAEU-20261128-091',
      payment_date: '2026-11-28',
      notes: 'Final settlement after volume rebate credit note CN-2026-DEV-901',
    });

    expect(paymentRes.success).toBe(true);
    const settledInv = paymentRes.data || paymentRes;
    expect(settledInv.paid_amount).toBe(2700.0);
    expect(settledInv.balance_due).toBe(150.0);
    expect(settledInv.payment_status).toBe('PARTIALLY_PAID');
    expect(settledInv.payments).toHaveLength(1);

    // Final settlement of remaining balance
    const finalPaymentRes = await api.post(`/api/v1/invoices/${invoice.id}/payments`, {
      amount: 150.0,
      payment_method: 'Credit Note Offset',
      payment_ref: creditNote.credit_note_number,
      payment_date: '2026-11-29',
      notes: `Settled with ${creditNote.credit_note_number}`,
    });

    expect(finalPaymentRes.success).toBe(true);
    const closedInv = finalPaymentRes.data || finalPaymentRes;
    expect(closedInv.paid_amount).toBe(2850.0);
    expect(closedInv.balance_due).toBe(0.0);
    expect(closedInv.payment_status).toBe('PAID');
    expect(closedInv.status).toBe('Paid');

    // ══════════════════════════════════════════════════════════════════════════
    // Complete Lineage Integrity Verification
    // ══════════════════════════════════════════════════════════════════════════
    expect(lead.id).toBeDefined();
    expect(rfq.lead_id).toBe(lead.id);
    expect(quote.rfq_id).toBe(rfq.id);
    expect(booking.quote_id).toBe(quote.id);
    expect(booking.rfq_id).toBe(rfq.id);
    expect(shipment.booking_id).toBe(booking.id);
    expect(shipment.source_quotation_id).toBe(quote.id);
    expect(siDoc.shipment_id).toBe(shipment.id);
    expect(hblDoc.shipment_id).toBe(shipment.id);
    expect(anDoc.shipment_id).toBe(shipment.id);
    expect(doDoc.shipment_id).toBe(shipment.id);
    expect(invoice.shipment_id).toBe(shipment.id);
    expect(invoice.booking_id).toBe(booking.id);
    expect(invoice.quotation_id).toBe(quote.id);
    expect(creditNote.invoice_id).toBe(invoice.id);
    expect(creditNote.shipment_id).toBe(shipment.id);
    expect(debitNote.shipment_number).toBe(shipment.shipment_number);
  });
});
