let nextId = 1;

/** A blank carton line for CartonLines. */
export const newCartonLine = (overrides = {}) => ({ id: nextId++, length: '', width: '', height: '', qty: '1', weight: '', ...overrides });
