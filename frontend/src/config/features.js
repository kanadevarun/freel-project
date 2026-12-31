// Air-first release: shipping-line (MSC, Maersk, ONE, Hapag-Lloyd) screens are hidden
// unless VITE_FEATURE_OCEAN_CARRIERS=true. Keep in step with FEATURE_OCEAN_CARRIERS on the server.
export const OCEAN_CARRIERS_ENABLED = import.meta.env.VITE_FEATURE_OCEAN_CARRIERS === 'true';

// First release: Finance is Invoices (with payments) and Reports. Debit and credit notes are
// hidden unless VITE_FEATURE_ADJUSTMENT_NOTES=true; a wrong invoice is cancelled and issued again.
// Credit notes have no server API yet, so turn this on only once that exists.
export const ADJUSTMENT_NOTES_ENABLED = import.meta.env.VITE_FEATURE_ADJUSTMENT_NOTES === 'true';

// First release: documents live on each RFQ and shipment. The separate Documents page (a list of
// every file) is hidden unless VITE_FEATURE_DOCUMENTS_LIBRARY=true; its address opens Shipments.
export const DOCUMENTS_LIBRARY_ENABLED = import.meta.env.VITE_FEATURE_DOCUMENTS_LIBRARY === 'true';
