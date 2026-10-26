import api from '../api';

const SUBSCRIPTION_BASE_URL = '/api/v1/subscription';

export const subscriptionAPI = {
  getWorkspace: async () => {
    const response = await api.get(`${SUBSCRIPTION_BASE_URL}`);
    return response?.data !== undefined ? response.data : response;
  },

  getPlans: async () => {
    const response = await api.get(`${SUBSCRIPTION_BASE_URL}/plans`);
    return response?.data !== undefined ? response.data : response;
  },

  changePlan: async (planId, billingCycle) => {
    const response = await api.post(`${SUBSCRIPTION_BASE_URL}/change`, {
      plan_id: planId,
      billing_cycle: billingCycle
    });
    return response?.data !== undefined ? response.data : response;
  },

  checkout: async (planId, billingCycle) => {
    const response = await api.post(`${SUBSCRIPTION_BASE_URL}/checkout`, {
      plan_id: planId,
      billing_cycle: billingCycle
    });
    return response?.data !== undefined ? response.data : response;
  },

  cancelSubscription: async () => {
    const response = await api.post(`${SUBSCRIPTION_BASE_URL}/cancel`);
    return response?.data !== undefined ? response.data : response;
  },

  reactivateSubscription: async () => {
    const response = await api.post(`${SUBSCRIPTION_BASE_URL}/reactivate`);
    return response?.data !== undefined ? response.data : response;
  },

  createCustomerPortal: async () => {
    const response = await api.post(`${SUBSCRIPTION_BASE_URL}/portal`);
    return response?.data !== undefined ? response.data : response;
  },

  previewPlanChange: async (planId, billingCycle) => {
    const response = await api.post(`${SUBSCRIPTION_BASE_URL}/plan/preview`, {
      plan_id: planId,
      billing_cycle: billingCycle
    });
    return response?.data !== undefined ? response.data : response;
  },

  getAddonConfigs: async () => {
    const response = await api.get(`${SUBSCRIPTION_BASE_URL}/addons/config`);
    return response?.data !== undefined ? response.data : response;
  },

  updateAddons: async (addonConfigId, quantity) => {
    const response = await api.post(`${SUBSCRIPTION_BASE_URL}/addons`, {
      addon_config_id: addonConfigId,
      quantity: quantity
    });
    return response?.data !== undefined ? response.data : response;
  }
};
