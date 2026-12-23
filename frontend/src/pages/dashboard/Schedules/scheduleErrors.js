/**
 * Turns carrier schedule errors into something a forwarder can act on.
 * Returns { title, message, action? } where action is { label, to }.
 */
const SETTINGS_ACTION = { label: 'Open carrier connections', to: '/dashboard/settings/carrier-integrations' };

export function carrierLabel(carrier) {
  return String(carrier || '').toLowerCase() === 'one' ? 'ONE' : 'MSC';
}

export function friendlyScheduleError(err, carrier, fallback) {
  const name = carrierLabel(carrier);
  const raw = String(err?.message || '').toLowerCase();
  const status = Number(err?.status) || 0;

  if (/decrypt|encryption key/.test(raw)) {
    return {
      title: `Your ${name} connection needs to be set up again`,
      message: `The saved ${name} login details can't be read any more. Re-enter them under Settings → Carrier connections, then search again.`,
      action: SETTINGS_ACTION,
    };
  }
  if (/integration not found|credentials must be provided|not configured|integration is currently disabled/.test(raw)) {
    return {
      title: `${name} isn't connected yet`,
      message: `Connect your ${name} account under Settings → Carrier connections to see live schedules.`,
      action: SETTINGS_ACTION,
    };
  }
  if (/capability/.test(raw)) {
    return {
      title: `This isn't switched on for ${name}`,
      message: `Your ${name} connection doesn't include this schedule type. Turn it on under Settings → Carrier connections.`,
      action: SETTINGS_ACTION,
    };
  }
  if (status === 401 || status === 403 || /unauthori[sz]ed|forbidden|authentication/.test(raw)) {
    return {
      title: `${name} didn't accept your login`,
      message: `Check the ${name} login details under Settings → Carrier connections.`,
      action: SETTINGS_ACTION,
    };
  }
  if (status === 409 || /already in progress/.test(raw)) {
    return { title: `${name} schedules are already updating`, message: 'Wait a moment, then try again.' };
  }
  if (status === 429 || /rate limit|too many/.test(raw)) {
    return { title: `${name} is busy`, message: 'Too many searches in a short time. Wait a minute and try again.' };
  }
  if (status >= 500 || status === 0 || /timeout|network|fetch|unavailable/.test(raw)) {
    return { title: `Couldn't reach ${name}`, message: `${name}'s schedule service didn't respond. Try again in a minute.` };
  }
  if (status === 400 || status === 422) {
    return {
      title: 'Please check your search',
      message: err?.message
        ? `${name} said: ${err.message}`
        : 'Check the port codes and dates, then try again.',
    };
  }
  return { title: 'Search failed', message: err?.message || fallback || 'Something went wrong. Please try again.' };
}
