// Air-first release: shipping-line (MSC, Maersk, ONE, Hapag-Lloyd) screens are hidden
// unless VITE_FEATURE_OCEAN_CARRIERS=true. Keep in step with FEATURE_OCEAN_CARRIERS on the server.
export const OCEAN_CARRIERS_ENABLED = import.meta.env.VITE_FEATURE_OCEAN_CARRIERS === 'true';
