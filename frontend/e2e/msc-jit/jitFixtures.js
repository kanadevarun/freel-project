/**
 * Deterministic Mock Fixtures & Route Handlers for MSC DCSA JIT Playwright Tests
 */

export const MOCK_JIT_EVENTS_PAGE_1 = {
  header: {
    apiVersion: '1.0',
    currentPage: 0,
    nextPage: 1,
    prevPage: null,
    lastPage: 2,
    firstPage: 0,
    eventsCount: 3,
  },
  berthEvents: [
    {
      eventId: 'evt-jit-001',
      eventCreatedDateTime: '2026-11-03T07:15:00Z',
      eventType: 'OPERATIONS',
      eventClassifierCode: 'ACT',
      eventDateTime: '2026-11-03T08:30:00+01:00',
      operationsEventTypeCode: 'ARRI',
      publisher: {
        publisherName: 'Antwerp Euroterminal N.V.',
        publisherRole: 'TERMINAL_OPERATOR',
      },
      publisherRole: 'TERMINAL_OPERATOR',
      eventLocation: {
        locationName: 'Antwerp PSA Noordzee Terminal',
        locationType: 'PORT',
        UNLocationCode: 'BEANR',
        facilitySMDGCode: 'PSA913',
        facilityTypeCode: 'BRTH',
        berthLocation: 'Quay 913',
      },
      portCallPhaseTypeCode: 'ALNG',
      facilityTypeCode: 'BRTH',
      delayReasonCode: '',
      remark: 'All fast alongside Quay 913 on schedule',
      transportCall: {
        transportCallID: 'tc-jit-991',
        transportCallReference: 'TCR-ANR-2026-11',
        portVisitReference: 'PVR-ANR-0081',
        carrierServiceCode: 'LION',
        carrierExportVoyageNumber: '2411W',
        carrierImportVoyageNumber: '2411E',
        transportCallSequenceNumber: 2,
        modeOfTransport: 'VESSEL',
        vessel: {
          vesselIMONumber: '9839272',
          vesselName: 'MSC ISABELLA',
          vesselFlag: 'PA',
          vesselCallSign: '3FDA2',
        },
      },
      vesselPosition: {
        latitude: '51.2721',
        longitude: '4.3218',
        timestamp: '2026-11-03T08:28:00Z',
      },
      milesToDestinationPort: 0,
      vesselDraft: 14.8,
      vesselDraftUnit: 'MTR',
      extensionsMsc: {
        ucId: 881203,
        routing: {
          previousPortCode: 'NLRTM',
          previousPortEtd: '2026-11-02T22:00:00Z',
          nextPortCode: 'FRLEH',
          nextPortEta: '2026-11-05T06:00:00Z',
        },
        move: {
          moveDischargeFull: 1420,
          moveDischargeEmpty: 120,
          moveLoadFull: 1850,
          moveLoadEmpty: 90,
          moveRestowFull: 12,
          moveRestowEmpty: 0,
        },
        terminal: {
          terminalName: 'Noordzee Terminal',
          mscTerminalCode: 'NZT913',
          berthLocation: 'Q913',
        },
        operatedBy: {
          vesselOperator: 'MSC Mediterranean Shipping Company S.A.',
        },
        pilotOnBoardTimeStamp: {
          piloteOnBoard: '2026-11-03T06:45:00+01:00',
        },
        isFakeCall: false,
        callStatus: {
          statusCode: 'CONFIRMED',
          description: 'Berth confirmed by marine terminal',
        },
      },
    },
    {
      eventId: 'evt-jit-002',
      eventCreatedDateTime: '2026-11-03T09:00:00Z',
      eventType: 'OPERATIONS',
      eventClassifierCode: 'EST',
      eventDateTime: '2026-11-03T10:00:00+01:00',
      operationsEventTypeCode: 'STRT',
      publisher: {
        publisherName: 'Antwerp Euroterminal N.V.',
        publisherRole: 'TERMINAL_OPERATOR',
      },
      publisherRole: 'TERMINAL_OPERATOR',
      eventLocation: {
        locationName: 'Antwerp PSA Noordzee Terminal',
        locationType: 'PORT',
        UNLocationCode: 'BEANR',
        facilitySMDGCode: 'PSA913',
        facilityTypeCode: 'BRTH',
        berthLocation: 'Quay 913',
      },
      portCallPhaseTypeCode: 'ALNG',
      facilityTypeCode: 'BRTH',
      delayReasonCode: '',
      remark: 'Discharge commencing 4 crane split',
      transportCall: {
        transportCallID: 'tc-jit-991',
        transportCallReference: 'TCR-ANR-2026-11',
        portVisitReference: 'PVR-ANR-0081',
        carrierServiceCode: 'LION',
        carrierExportVoyageNumber: '2411W',
        carrierImportVoyageNumber: '2411E',
        transportCallSequenceNumber: 2,
        modeOfTransport: 'VESSEL',
        vessel: {
          vesselIMONumber: '9839272',
          vesselName: 'MSC ISABELLA',
          vesselFlag: 'PA',
          vesselCallSign: '3FDA2',
        },
      },
      vesselPosition: null,
      milesToDestinationPort: 0,
      vesselDraft: 14.8,
      vesselDraftUnit: 'MTR',
      extensionsMsc: {
        ucId: 881203,
        isFakeCall: false,
        callStatus: {
          statusCode: 'OPERATING',
          description: 'Cargo operations active',
        },
      },
    },
    {
      eventId: 'evt-jit-003',
      eventCreatedDateTime: '2026-11-03T06:00:00Z',
      eventType: 'OPERATIONS',
      eventClassifierCode: 'PLN',
      eventDateTime: '2026-11-04T18:00:00+01:00',
      operationsEventTypeCode: 'DEPA',
      publisher: {
        publisherName: 'MSC Mediterranean Shipping Company',
        publisherRole: 'CARRIER',
      },
      publisherRole: 'CARRIER',
      eventLocation: {
        locationName: 'Antwerp PSA Noordzee Terminal',
        locationType: 'PORT',
        UNLocationCode: 'BEANR',
        facilitySMDGCode: 'PSA913',
        facilityTypeCode: 'BRTH',
        berthLocation: 'Quay 913',
      },
      portCallPhaseTypeCode: 'OUTB',
      facilityTypeCode: 'BRTH',
      delayReasonCode: '',
      remark: 'Planned departure toward Le Havre',
      transportCall: {
        transportCallID: 'tc-jit-991',
        transportCallReference: 'TCR-ANR-2026-11',
        portVisitReference: 'PVR-ANR-0081',
        carrierServiceCode: 'LION',
        carrierExportVoyageNumber: '2411W',
        carrierImportVoyageNumber: '2411E',
        transportCallSequenceNumber: 2,
        modeOfTransport: 'VESSEL',
        vessel: {
          vesselIMONumber: '9839272',
          vesselName: 'MSC ISABELLA',
          vesselFlag: 'PA',
          vesselCallSign: '3FDA2',
        },
      },
      vesselPosition: null,
      milesToDestinationPort: 0,
      vesselDraft: 14.8,
      vesselDraftUnit: 'MTR',
      extensionsMsc: {
        ucId: 881203,
        isFakeCall: false,
        callStatus: {
          statusCode: 'SCHEDULED',
          description: 'Planned outbound departure',
        },
      },
    },
  ],
};

export const MOCK_JIT_EVENTS_PAGE_2 = {
  header: {
    apiVersion: '1.0',
    currentPage: 1,
    nextPage: null,
    prevPage: 0,
    lastPage: 1,
    firstPage: 0,
    eventsCount: 1,
  },
  berthEvents: [
    {
      eventId: 'evt-jit-004',
      eventCreatedDateTime: '2026-11-04T12:00:00Z',
      eventType: 'OPERATIONS',
      eventClassifierCode: 'REQ',
      eventDateTime: '2026-11-05T07:00:00+00:00',
      operationsEventTypeCode: 'ARRI',
      publisher: {
        publisherName: 'Port of Le Havre Authority',
        publisherRole: 'PORT_AUTHORITY',
      },
      publisherRole: 'PORT_AUTHORITY',
      eventLocation: {
        locationName: 'Terminal de France Le Havre',
        locationType: 'PORT',
        UNLocationCode: 'FRLEH',
        facilitySMDGCode: 'TDF01',
        facilityTypeCode: 'BRTH',
        berthLocation: 'Poste 1',
      },
      portCallPhaseTypeCode: 'INBD',
      facilityTypeCode: 'BRTH',
      delayReasonCode: '',
      remark: 'Requested arrival window requested by port captain',
      transportCall: {
        transportCallID: 'tc-jit-992',
        transportCallReference: 'TCR-LEH-2026-11',
        portVisitReference: 'PVR-LEH-0042',
        carrierServiceCode: 'LION',
        carrierExportVoyageNumber: '2411W',
        carrierImportVoyageNumber: '2411E',
        transportCallSequenceNumber: 3,
        modeOfTransport: 'VESSEL',
        vessel: {
          vesselIMONumber: '9839272',
          vesselName: 'MSC ISABELLA',
          vesselFlag: 'PA',
          vesselCallSign: '3FDA2',
        },
      },
      vesselPosition: null,
      milesToDestinationPort: 180,
      vesselDraft: 14.5,
      vesselDraftUnit: 'MTR',
      extensionsMsc: {
        ucId: 881204,
        isFakeCall: false,
        callStatus: {
          statusCode: 'PLANNED',
          description: 'Awaiting pilot confirmation',
        },
      },
    },
  ],
};

export const MOCK_SUBMISSIONS_HISTORY = {
  items: [
    {
      id: 101,
      org_id: 1,
      carrier_code: 'msc',
      api_version: 'v1.0',
      vessel_imo_number: '9839272',
      vessel_name: 'MSC ISABELLA',
      un_location_code: 'BEANR',
      facility_type_code: 'BRTH',
      operations_event_type_code: 'ARRI',
      event_classifier_code: 'ACT',
      event_date_time: '2026-11-03T08:30:00Z',
      idempotency_hash: 'a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2',
      status: 'SUBMITTED',
      provider_status_code: 201,
      provider_response_body: '{"message":"Timestamp accepted","eventId":"msc-jit-ack-101"}',
      error_message: '',
      created_by_user_id: 1,
      created_at: '2026-11-03T08:31:00Z',
      updated_at: '2026-11-03T08:31:02Z',
    },
    {
      id: 102,
      org_id: 1,
      carrier_code: 'msc',
      api_version: 'v1.0',
      vessel_imo_number: '9839272',
      vessel_name: 'MSC ISABELLA',
      un_location_code: 'BEANR',
      facility_type_code: 'BRTH',
      operations_event_type_code: 'STRT',
      event_classifier_code: 'ACT',
      event_date_time: '2026-11-03T09:45:00Z',
      idempotency_hash: 'b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3',
      status: 'AMBIGUOUS_TIMEOUT',
      provider_status_code: 504,
      provider_response_body: '{"error":"Gateway Timeout awaiting APIM response"}',
      error_message: 'Gateway timeout awaiting MSC confirmation',
      created_by_user_id: 1,
      created_at: '2026-11-03T09:46:00Z',
      updated_at: '2026-11-03T09:46:30Z',
    },
    {
      id: 103,
      org_id: 1,
      carrier_code: 'msc',
      api_version: 'v1.0',
      vessel_imo_number: '9321483',
      vessel_name: 'MSC OSCAR',
      un_location_code: 'NLRTM',
      facility_type_code: 'PBTH',
      operations_event_type_code: 'ARRI',
      event_classifier_code: 'EST',
      event_date_time: '2026-11-03T14:00:00Z',
      idempotency_hash: 'c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4',
      status: 'SUBMITTING',
      provider_status_code: null,
      provider_response_body: '',
      error_message: '',
      created_by_user_id: 1,
      created_at: '2026-11-03T10:00:00Z',
      updated_at: '2026-11-03T10:00:00Z',
    },
    {
      id: 104,
      org_id: 1,
      carrier_code: 'msc',
      api_version: 'v1.0',
      vessel_imo_number: '9211020',
      vessel_name: 'MSC INES',
      un_location_code: 'DEHAM',
      facility_type_code: 'ANCH',
      operations_event_type_code: 'DEPA',
      event_classifier_code: 'REQ',
      event_date_time: '2026-11-03T16:00:00Z',
      idempotency_hash: 'd4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4e5',
      status: 'FAILED',
      provider_status_code: 400,
      provider_response_body: '{"error":"Invalid facility code ANCH for departure"}',
      error_message: 'Invalid facility code ANCH for departure',
      created_by_user_id: 1,
      created_at: '2026-11-03T10:15:00Z',
      updated_at: '2026-11-03T10:15:05Z',
    },
  ],
  total: 4,
  limit: 20,
  offset: 0,
};

/**
 * Setup default MSC JIT route interception for a Playwright page.
 * Strictly guarantees ZERO live requests go to carrier endpoints.
 */
export async function setupJitMockRoutes(page, overrides = {}) {
  await page.route('**/api/v1/carriers/msc/jit/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    // 1. Submit Timestamps (POST)
    if (path.includes('/timestamps') && method === 'POST') {
      if (overrides.submitHandler) {
        return overrides.submitHandler(route);
      }
      return route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          message: 'Timestamp submitted successfully to MSC',
          submission_id: 999,
          status_code: 201,
        }),
      });
    }

    // 2. Latest Port Events (GET /ports/:unLocationCode/latest)
    if (path.includes('/ports/') && path.includes('/latest')) {
      if (overrides.portEventsHandler) {
        return overrides.portEventsHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_JIT_EVENTS_PAGE_1,
        }),
      });
    }

    // 3. Submissions History (GET /submissions)
    if (path.includes('/submissions') && method === 'GET') {
      if (overrides.submissionsHandler) {
        return overrides.submissionsHandler(route);
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: MOCK_SUBMISSIONS_HISTORY,
        }),
      });
    }

    // 4. Events Explorer (GET /events)
    if (path.includes('/events') && method === 'GET') {
      if (overrides.eventsHandler) {
        return overrides.eventsHandler(route);
      }
      const cursor = url.searchParams.get('cursor');
      const responseData = cursor === '1' ? MOCK_JIT_EVENTS_PAGE_2 : MOCK_JIT_EVENTS_PAGE_1;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data: responseData,
        }),
      });
    }

    return route.continue();
  });
}

