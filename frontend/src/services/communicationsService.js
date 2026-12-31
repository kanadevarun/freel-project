/**
 * communicationsService.js — API client for the LogisticsHQ Email & Communications Workspace.
 */

import api from './api';

export const communicationsService = {
  /**
   * List all accessible email accounts for the authenticated user's organization.
   * @returns {Promise<Array>} List of EmailAccountSummary objects.
   */
  async getAccounts() {
    const res = await api.get('/api/v1/communications/accounts');
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Get details for a specific email account.
   * @param {number|string} accountId
   * @returns {Promise<Object>}
   */
  async getAccount(accountId) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}`);
    return res?.data || res;
  },

  /**
   * Disconnect a connected email account.
   * @param {number|string} accountId
   * @returns {Promise<Object>}
   */
  async disconnectAccount(accountId) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/disconnect`, {});
    return res?.data || res;
  },

  /**
   * List folders for an authorized email account.
   * @param {number|string} accountId
   * @returns {Promise<Array>}
   */
  async getFolders(accountId) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/folders`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * List conversation threads for an account, with search, filtering, and pagination.
   * @param {number|string} accountId
   * @param {Object} [params]
   * @param {number} [params.folderId]
   * @param {string} [params.q]
   * @param {boolean} [params.unread]
   * @param {boolean} [params.starred]
   * @param {boolean} [params.archived]
   * @param {boolean} [params.hasAttachments]
   * @param {string} [params.sort]
   * @param {number} [params.limit=50]
   * @param {number} [params.offset=0]
   * @returns {Promise<Array>}
   */
  async getThreads(accountId, params = {}) {
    const query = new URLSearchParams();
    if (params.folderId) query.set('folder_id', params.folderId);
    if (params.limit) query.set('limit', params.limit);
    if (params.offset) query.set('offset', params.offset);
    if (params.q) query.set('q', params.q);
    if (params.unread !== undefined) query.set('unread', params.unread);
    if (params.starred !== undefined) query.set('starred', params.starred);
    if (params.archived !== undefined) query.set('archived', params.archived);
    if (params.hasAttachments !== undefined) query.set('has_attachments', params.hasAttachments);
    if (params.labelId) query.set('label_id', params.labelId);
    if (params.sort) query.set('sort', params.sort);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/threads${queryString}`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Archive or unarchive a conversation thread.
   * @param {number|string} accountId
   * @param {number|string} threadId
   * @param {boolean} [isArchived=true]
   * @returns {Promise<Object>}
   */
  /** Move a thread to Trash, or back out with isTrashed false. */
  async trashThread(accountId, threadId, isTrashed = true) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/threads/${threadId}/trash`, { is_trashed: isTrashed });
    return res?.data || res;
  },

  /** The mailbox's labels, each with id, name, color and thread_count. */
  async getLabels(accountId) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/labels`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  async createLabel(accountId, name) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/labels`, { name });
    return res?.data || res;
  },

  /** Replace a thread's labels with labelIds. */
  async setThreadLabels(accountId, threadId, labelIds) {
    const res = await api.put(`/api/v1/communications/accounts/${accountId}/threads/${threadId}/labels`, { label_ids: labelIds });
    return res?.data || res;
  },

  async archiveThread(accountId, threadId, isArchived = true) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/threads/${threadId}/archive`, {
      is_archived: isArchived,
    });
    return res?.data || res;
  },

  /**
   * Star or unstar a conversation thread.
   * @param {number|string} accountId
   * @param {number|string} threadId
   * @param {boolean} [isStarred=true]
   * @returns {Promise<Object>}
   */
  async starThread(accountId, threadId, isStarred = true) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/threads/${threadId}/star`, {
      is_starred: isStarred,
    });
    return res?.data || res;
  },

  /**
   * Mark a message as read or unread.
   * @param {number|string} accountId
   * @param {number|string} messageId
   * @param {boolean} [isRead=true]
   * @returns {Promise<Object>}
   */
  async markMessageRead(accountId, messageId, isRead = true) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/messages/${messageId}/read`, {
      is_read: isRead,
    });
    return res?.data || res;
  },

  /**
   * Trigger mailbox delta synchronization.
   * @param {number|string} accountId
   * @param {boolean} [forceFull=false]
   * @returns {Promise<Object>}
   */
  async triggerSync(accountId, forceFull = false) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/sync`, {
      force_full: forceFull,
    });
    return res?.data || res;
  },

  /**
   * Get thread detail including messages, attachments, and CRM associations.
   * @param {number|string} accountId
   * @param {number|string} threadId
   * @param {AbortSignal} [signal]
   * @returns {Promise<Object>}
   */
  async getThreadDetail(accountId, threadId, signal) {
    const url = `/api/v1/communications/accounts/${accountId}/threads/${threadId}`;
    const res = signal ? await api.get(url, { signal }) : await api.get(url);
    return res?.data || res;
  },

  /**
   * Link an email conversation thread to a CRM Lead.
   * @param {number|string} threadId
   * @param {number|string} leadId
   * @param {string} [associationType='MANUAL_LINK']
   * @returns {Promise<Object>}
   */
  async associateLead(threadId, leadId, associationType = 'MANUAL_LINK') {
    const res = await api.post(`/api/v1/communications/threads/${threadId}/lead-associations`, {
      lead_id: Number(leadId),
      association_type: associationType,
    });
    return res?.data || res;
  },

  /**
   * Link an email conversation thread to a CRM Customer.
   * @param {number|string} threadId
   * @param {number|string} customerId
   * @param {string} [associationType='MANUAL_LINK']
   * @returns {Promise<Object>}
   */
  async associateCustomer(threadId, customerId, associationType = 'MANUAL_LINK') {
    const res = await api.post(`/api/v1/communications/threads/${threadId}/customer-associations`, {
      customer_id: Number(customerId),
      association_type: associationType,
    });
    return res?.data || res;
  },

  /**
   * Link an email conversation thread to a CRM RFQ.
   * @param {number|string} threadId
   * @param {number|string} rfqId
   * @param {string} [associationType='MANUAL_LINK']
   * @returns {Promise<Object>}
   */
  async associateRFQ(threadId, rfqId, associationType = 'MANUAL_LINK') {
    const res = await api.post(`/api/v1/communications/threads/${threadId}/rfq-associations`, {
      rfq_id: Number(rfqId),
      association_type: associationType,
    });
    return res?.data || res;
  },

  /**
   * Remove a CRM association from a conversation thread.
   * @param {number|string} threadId
   * @param {'LEAD'|'CUSTOMER'|'RFQ'} entityType
   * @param {number|string} entityId
   * @returns {Promise<Object>}
   */
  async removeAssociation(threadId, entityType, entityId) {
    const normalizedType = String(entityType).toUpperCase();
    let url;
    if (normalizedType === 'LEAD') {
      url = `/api/v1/communications/threads/${threadId}/lead-associations/${entityId}`;
    } else if (normalizedType === 'CUSTOMER') {
      url = `/api/v1/communications/threads/${threadId}/customer-associations/${entityId}`;
    } else if (normalizedType === 'RFQ') {
      url = `/api/v1/communications/threads/${threadId}/rfq-associations/${entityId}`;
    } else {
      throw new Error(`Unsupported CRM entity type: ${entityType}`);
    }
    const res = await api.delete(url);
    return res?.data || res;
  },

  /**
   * Search CRM entities (LEAD, CUSTOMER, RFQ) for manual linking.
   * @param {'LEAD'|'CUSTOMER'|'RFQ'} entityType
   * @param {string} query
   * @param {number} [limit=10]
   * @returns {Promise<Array<{ entity_type: string, entity_id: number, name: string, subtitle?: string }>>}
   */
  async searchCRMEntities(entityType, query, limit = 10) {
    const res = await api.get('/api/v1/communications/crm/search', {
      params: { type: entityType, q: query, limit },
    });
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Get intelligent, explainable association suggestions for a thread.
   * @param {number|string} accountId
   * @param {number|string} threadId
   * @returns {Promise<Array<{ entity_type: string, entity_id: number, name: string, reason: string, confidence: string }>>}
   */
  async getSuggestedAssociations(accountId, threadId) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/threads/${threadId}/suggestions`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Fetch conversation threads associated with a specific CRM entity for timeline view.
   * @param {'LEAD'|'CUSTOMER'|'RFQ'} entityType
   * @param {number|string} entityId
   * @returns {Promise<Array>}
   */
  async getThreadsForEntity(entityType, entityId) {
    const normalizedType = String(entityType).toUpperCase();
    let url;
    if (normalizedType === 'LEAD') {
      url = `/api/v1/communications/crm/leads/${entityId}/threads`;
    } else if (normalizedType === 'CUSTOMER') {
      url = `/api/v1/communications/crm/customers/${entityId}/threads`;
    } else if (normalizedType === 'RFQ') {
      url = `/api/v1/communications/crm/rfqs/${entityId}/threads`;
    } else {
      throw new Error(`Unsupported CRM entity type: ${entityType}`);
    }
    const res = await api.get(url);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Retrieve CRM associations for a conversation thread.
   * @param {number|string} threadId
   * @returns {Promise<Object>}
   */
  async getCRMContext(threadId) {
    const res = await api.get(`/api/v1/communications/threads/${threadId}/crm-context`);
    return res?.data || res;
  },

  /**
   * Check whether a communications provider is configured on the server.
   * @param {string} [provider='microsoft']
   * @returns {Promise<{ configured: boolean, provider: string }>}
   */
  async getOAuthStatus(provider = 'microsoft') {
    const res = await api.get(`/api/v1/communications/oauth/${provider}/config`);
    return res?.data || res;
  },

  /**
   * Initiate OAuth authorization flow and obtain the authorization redirect URL.
   * @param {string} [provider='microsoft']
   * @param {Object} [params]
   * @param {string} [params.accessLevel='PRIVATE']
   * @param {Array<string>} [params.allowedRoles]
   * @returns {Promise<{ auth_url: string }>}
   */
  async initiateOAuth(provider = 'microsoft', params = {}) {
    const query = new URLSearchParams();
    if (params.accessLevel) query.set('access_level', params.accessLevel);
    if (params.allowedRoles && params.allowedRoles.length > 0) {
      query.set('allowed_roles', params.allowedRoles.join(','));
    }
    const queryString = query.toString() ? `?${query.toString()}` : '';
    const res = await api.get(`/api/v1/communications/oauth/${provider}/authorize${queryString}`);
    return res?.data || res;
  },

  /**
   * Helper to retrieve OAuth authorization URL string for a provider.
   * @param {string} [provider='microsoft']
   * @param {string} [accessLevel='SHARED_TEAM']
   * @param {Array<string>} [allowedRoles=[]]
   * @returns {Promise<string|null>}
   */
  async getAuthorizeUrl(provider = 'microsoft', accessLevel = 'SHARED_TEAM', allowedRoles = []) {
    const res = await this.initiateOAuth(provider, { accessLevel, allowedRoles });
    return res?.auth_url || res?.data?.auth_url || null;
  },

  /**
   * Programmatically complete OAuth code exchange.
   * @param {string} [provider='microsoft']
   * @param {string} code
   * @param {string} state
   * @returns {Promise<Object>} Connected EmailAccountSummary.
   */
  async completeOAuth(provider = 'microsoft', code, state) {
    const res = await api.post(`/api/v1/communications/oauth/${provider}/callback`, { code, state });
    return res?.data || res;
  },

  /**
   * Synchronize mailbox folders from the remote provider.
   * @param {number|string} accountId
   * @returns {Promise<Array>}
   */
  async syncFolders(accountId) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/sync-folders`, {});
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Retrieve messages directly from the provider.
   * @param {number|string} accountId
   * @param {Object} [params]
   * @param {string} [params.folderId]
   * @param {number} [params.limit=50]
   * @param {string} [params.pageToken]
   * @returns {Promise<{ messages: Array, next_page_token?: string }>}
   */
  async getAccountMessages(accountId, params = {}) {
    const query = new URLSearchParams();
    if (params.folderId) query.set('folder_id', params.folderId);
    if (params.limit) query.set('limit', params.limit);
    if (params.pageToken) query.set('page_token', params.pageToken);

    const queryString = query.toString() ? `?${query.toString()}` : '';
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/messages${queryString}`);
    return res?.data || res;
  },

  /**
   * Retrieve message detail directly from the provider.
   * @param {number|string} accountId
   * @param {string} messageId
   * @returns {Promise<Object>}
   */
  async getMessageDetail(accountId, messageId) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/messages/${messageId}`);
    return res?.data || res;
  },

  /**
   * Send a new outbound email with optional attachments and idempotency protection.
   * @param {number|string} accountId
   * @param {Object} payload
   * @param {string} [idempotencyKey]
   * @returns {Promise<Object>}
   */
  async sendEmail(accountId, payload, idempotencyKey) {
    const headers = {};
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/send`, payload, { headers });
    return res?.data || res;
  },

  /**
   * Create a new draft message.
   * @param {number|string} accountId
   * @param {Object} payload
   * @returns {Promise<Object>}
   */
  async createDraft(accountId, payload) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/drafts`, payload);
    return res?.data || res;
  },

  /**
   * List all drafts for a mailbox.
   * @param {number|string} accountId
   * @param {Object} [params]
   * @returns {Promise<Array>}
   */
  async listDrafts(accountId, params = {}) {
    const query = new URLSearchParams();
    if (params.limit) query.set('limit', params.limit);
    if (params.offset) query.set('offset', params.offset);
    const queryString = query.toString() ? `?${query.toString()}` : '';
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/drafts${queryString}`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Retrieve a draft message by its local ID.
   * @param {number|string} accountId
   * @param {number|string} draftId
   * @returns {Promise<Object>}
   */
  async getDraft(accountId, draftId) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/drafts/${draftId}`);
    return res?.data || res;
  },

  /**
   * Update an existing draft message.
   * @param {number|string} accountId
   * @param {number|string} draftId
   * @param {Object} payload
   * @returns {Promise<Object>}
   */
  async updateDraft(accountId, draftId, payload) {
    const res = await api.put(`/api/v1/communications/accounts/${accountId}/drafts/${draftId}`, payload);
    return res?.data || res;
  },

  /**
   * Send an existing draft message.
   * @param {number|string} accountId
   * @param {number|string} draftId
   * @param {string} [idempotencyKey]
   * @returns {Promise<Object>}
   */
  async sendDraft(accountId, draftId, idempotencyKey) {
    const headers = {};
    if (idempotencyKey) {
      headers['Idempotency-Key'] = idempotencyKey;
    }
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/drafts/${draftId}/send`, {}, { headers });
    return res?.data || res;
  },

  /**
   * Delete an existing draft message.
   * @param {number|string} accountId
   * @param {number|string} draftId
   * @returns {Promise<Object>}
   */
  async deleteDraft(accountId, draftId) {
    const res = await api.delete(`/api/v1/communications/accounts/${accountId}/drafts/${draftId}`);
    return res?.data || res;
  },

  /**
   * Add a file attachment to a draft.
   * @param {number|string} accountId
   * @param {number|string} draftId
   * @param {Object} attachmentInput
   * @returns {Promise<Object>}
   */
  async addDraftAttachment(accountId, draftId, attachmentInput) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/drafts/${draftId}/attachments`, attachmentInput);
    return res?.data || res;
  },

  /**
   * Remove an attachment from a draft.
   * @param {number|string} accountId
   * @param {number|string} draftId
   * @param {number|string} attachmentId
   * @returns {Promise<Object>}
   */
  async deleteDraftAttachment(accountId, draftId, attachmentId) {
    const res = await api.delete(`/api/v1/communications/accounts/${accountId}/drafts/${draftId}/attachments/${attachmentId}`);
    return res?.data || res;
  },

  /**
   * Create a reply draft to an existing message.
   * @param {number|string} accountId
   * @param {number|string} messageId
   * @param {Object} payload
   * @param {boolean} [replyAll=false]
   * @returns {Promise<Object>}
   */
  async replyToMessage(accountId, messageId, payload, replyAll = false) {
    const endpoint = replyAll ? 'reply-all' : 'reply';
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/messages/${messageId}/${endpoint}`, payload);
    return res?.data || res;
  },

  /**
   * Create a forward draft for an existing message.
   * @param {number|string} accountId
   * @param {number|string} messageId
   * @param {Object} payload
   * @returns {Promise<Object>}
   */
  async forwardMessage(accountId, messageId, payload) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/messages/${messageId}/forward`, payload);
    return res?.data || res;
  },

  /**
   * Check status of an outbound operation.
   * @param {number|string} accountId
   * @param {string} idempotencyKey
   * @returns {Promise<Object>}
   */
  async getOutboundOperation(accountId, idempotencyKey) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/operations/${idempotencyKey}`);
    return res?.data || res;
  },

  /**
   * Download a stored email attachment.
   * @param {number|string} accountId
   * @param {number|string} attachmentId
   * @returns {Promise<Blob>}
   */
  async downloadAttachment(accountId, attachmentId) {
    const res = await api.get(`/api/v1/communications/accounts/${accountId}/attachments/${attachmentId}/download`, { responseType: 'blob' });
    return res;
  },

  /**
   * Get AI insights for a conversation thread (Task 10).
   * @param {number|string} threadId
   * @returns {Promise<Array>}
   */
  async getThreadInsights(threadId) {
    const res = await api.get(`/api/v1/communications/threads/${threadId}/insights`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : (Array.isArray(res?.insights) ? res.insights : []));
  },

  /**
   * Force AI triage and RFQ extraction for a thread (Task 10).
   * @param {number|string} threadId
   * @returns {Promise<Object>}
   */
  async triageThread(threadId) {
    const res = await api.post(`/api/v1/communications/threads/${threadId}/triage`, {});
    return res?.data || res;
  },

  /**
   * Generate customer clarification draft (Task 10).
   * @param {number|string} insightId
   * @returns {Promise<string>}
   */
  async generateClarification(insightId) {
    const res = await api.post(`/api/v1/communications/insights/${insightId}/generate-clarification`, {});
    return res?.data?.draft_body || res?.draft_body || '';
  },

  /**
   * Create an RFQ from an AI insight after human review (Task 10).
   * @param {number|string} insightId
   * @param {Object} payload
   * @returns {Promise<Object>}
   */
  async createRfqFromInsight(insightId, payload) {
    const res = await api.post(`/api/v1/communications/insights/${insightId}/create-rfq`, payload);
    return res?.data || res;
  },

  /**
   * Retrieve active organization email settings (Task 11).
   * @returns {Promise<Object>}
   */
  async getEmailSettings() {
    const res = await api.get('/api/v1/communications/settings');
    return res?.data || res;
  },

  /**
   * Update organization email settings (Task 11).
   * @param {Object} settings
   * @returns {Promise<Object>}
   */
  async updateEmailSettings(settings) {
    const res = await api.put('/api/v1/communications/settings', settings);
    return res?.data || res;
  },

  /**
   * Retrieve aggregated AI email triage activity metrics (Task 11).
   * @returns {Promise<Object>}
   */
  async getAIProcessingActivity() {
    const res = await api.get('/api/v1/communications/settings/activity');
    return res?.data || res;
  },

  /**
   * Update mailbox configuration (display name, access level, processing toggle) (Task 11).
   * @param {number|string} accountId
   * @param {Object} config
   * @returns {Promise<Object>}
   */
  async updateAccountConfiguration(accountId, config) {
    const res = await api.put(`/api/v1/communications/accounts/${accountId}/configuration`, config);
    return res?.data || res;
  },

  /**
   * Toggle AI processing on/off for a specific mailbox (Task 11).
   * @param {number|string} accountId
   * @returns {Promise<Object>}
   */
  async toggleAccountProcessing(accountId) {
    const res = await api.post(`/api/v1/communications/accounts/${accountId}/toggle-processing`, {});
    return res?.data || res;
  },

  /**
   * List detected shipment parameter changes for a thread (Task 13).
   * @param {number|string} threadId
   * @returns {Promise<Array>}
   */
  async getThreadShipmentChanges(threadId) {
    const res = await api.get(`/api/v1/communications/threads/${threadId}/shipment-changes`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * List detected shipment parameter changes for an RFQ (Task 13).
   * @param {number|string} rfqId
   * @returns {Promise<Array>}
   */
  async getRfqShipmentChanges(rfqId) {
    const res = await api.get(`/api/v1/communications/rfqs/${rfqId}/shipment-changes`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Approve and apply a detected shipment parameter change to the RFQ (Task 13).
   * @param {number|string} changeId
   * @returns {Promise<Object>}
   */
  async approveShipmentChange(changeId) {
    const res = await api.post(`/api/v1/communications/shipment-changes/${changeId}/approve`, {});
    return res?.data || res;
  },

  /**
   * Reject a detected shipment parameter change (Task 13).
   * @param {number|string} changeId
   * @returns {Promise<Object>}
   */
  async rejectShipmentChange(changeId) {
    const res = await api.post(`/api/v1/communications/shipment-changes/${changeId}/reject`, {});
    return res?.data || res;
  },

  /**
   * Update the proposed new value of a pending shipment change before approval (Task 14).
   * @param {number|string} changeId
   * @param {string} newValue
   * @returns {Promise<Object>}
   */
  async updateShipmentChangeValue(changeId, newValue) {
    const res = await api.put(`/api/v1/communications/shipment-changes/${changeId}`, { new_value: newValue });
    return res?.data || res;
  },

  /**
   * Bulk-approve multiple detected shipment parameter changes in batch (Task 14).
   * @param {Array<number|string>} changeIds
   * @returns {Promise<Object>}
   */
  async bulkApproveShipmentChanges(changeIds) {
    const res = await api.post(`/api/v1/communications/shipment-changes/bulk-approve`, { change_ids: changeIds });
    return res?.data || res;
  },

  /**
   * Prepare a structured customer quotation email draft from an approved quote (Task 14).
   * @param {number|string} rfqId
   * @param {number|string} [quoteId]
   * @returns {Promise<Object>}
   */
  async prepareQuotationDraft(rfqId, quoteId) {
    const res = await api.post(`/api/v1/communications/rfqs/${rfqId}/prepare-quotation-draft`, { quote_id: quoteId ? Number(quoteId) : undefined });
    return res?.data || res;
  },

  /**
   * Retrieve holistic operational analytics and telemetry (Task 17).
   * @returns {Promise<Object>}
   */
  async getOperationalAnalytics() {
    const res = await api.get('/api/v1/communications/analytics/overview');
    return res?.data || res;
  },

  /**
   * Retrieve recent webhook and synchronization events (Task 17).
   * @param {number} [limit=50]
   * @returns {Promise<Array>}
   */
  async getRecentWebhookEvents(limit = 50) {
    const res = await api.get(`/api/v1/communications/analytics/events?limit=${limit}`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Retrieve recent outbound operations audit log (Task 17).
   * @param {number} [limit=50]
   * @returns {Promise<Array>}
   */
  async getRecentOutboundOperations(limit = 50) {
    const res = await api.get(`/api/v1/communications/analytics/outbound?limit=${limit}`);
    return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
  },

  /**
   * Retrieve high-level QA summary, KPI metrics, and release blockers (Task 20).
   * @returns {Promise<Object>}
   */
  async getQASummary() {
    try {
      const res = await api.get('/api/v1/communications/qa-results/summary');
      return res?.data || res;
    } catch (err) {
      console.warn('Failed to fetch QA summary from backend, returning cached test metadata:', err);
      return null;
    }
  },

  /**
   * Retrieve QA test catalog with filtering and search (Task 20).
   * @param {Object} [filters={}]
   * @returns {Promise<Object>}
   */
  async getQAResults(filters = {}) {
    const params = new URLSearchParams();
    if (filters.suite) params.append('suite', filters.suite);
    if (filters.status) params.append('status', filters.status);
    if (filters.module) params.append('module', filters.module);
    if (filters.test_type) params.append('test_type', filters.test_type);
    if (filters.execution_mode) params.append('execution_mode', filters.execution_mode);
    if (filters.search) params.append('search', filters.search);
    if (filters.page) params.append('page', filters.page);
    if (filters.limit) params.append('limit', filters.limit);

    try {
      const res = await api.get(`/api/v1/communications/qa-results?${params.toString()}`);
      return res?.data || res;
    } catch (err) {
      console.warn('Failed to fetch QA results from backend, returning cached test metadata:', err);
      return { total: 0, page: 1, limit: 50, tests: [] };
    }
  },

  /**
   * Retrieve historical QA execution runs (Task 20).
   * @returns {Promise<Array>}
   */
  async getQARunHistory() {
    try {
      const res = await api.get('/api/v1/communications/qa-results/runs');
      return Array.isArray(res) ? res : (Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      console.warn('Failed to fetch QA runs from backend, returning fallback runs:', err);
      return [];
    }
  },
};

export default communicationsService;

