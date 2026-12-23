/**
 * mock_msc_server.js
 *
 * Dedicated Mock DCSA Commercial Schedules Gateway Server for Playwright & E2E Testing.
 * Emulates official MSC DCSA Commercial Schedules OpenAPI specification (versions 1.0/1.1):
 *   - GET /events (connectivity probe)
 *   - GET /point-to-point-routes
 *   - GET /vessel-schedules
 *   - GET /port-schedules
 *
 * Listens on port 9099 by default (configurable via PORT).
 */

const http = require('http');

const PORT = parseInt(process.env.MOCK_MSC_PORT || '9099', 10);

// In-memory 10-minute duplicate suppression store for JIT timestamp submissions
const recentJitSubmissions = new Map();

const server = http.createServer((req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const searchParams = parsedUrl.searchParams;

  // Set CORS & JSON headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  // Connectivity probe from adapter.TestConnection()
  if (pathname === '/events' && req.method === 'GET' && !searchParams.get('vesselIMONumber') && !searchParams.get('unLocationCode') && !searchParams.get('cursor')) {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([]));
    return;
  }

  // 1. Point-to-Point Routes
  if (pathname === '/point-to-point-routes') {
    const receipt = searchParams.get('placeOfReceipt');
    const delivery = searchParams.get('placeOfDelivery');
    const cursor = searchParams.get('cursor');
    const simulateError = searchParams.get('simulate_error');
    const simulateEmpty = searchParams.get('simulate_empty');

    if (simulateError === '500') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Internal MSC Gateway Error', code: 'INTERNAL_ERROR' }));
      return;
    }

    if (simulateEmpty === 'true') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
      return;
    }

    // Return empty results for corridor testing
    if (delivery === 'BEANR') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
      return;
    }

    // Return page 2 if cursor token matches
    if (cursor === 'cursor_page_2') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
      });
      res.end(JSON.stringify([
        {
          solutionNumber: 201,
          placeOfReceipt: {
            facilityTypeCode: 'POTE',
            location: { UNLocationCode: receipt || 'INNSA', locationName: 'Nhava Sheva' },
            dateTime: '2026-11-20T08:00:00Z',
          },
          placeOfDelivery: {
            facilityTypeCode: 'POTE',
            location: { UNLocationCode: delivery || 'NLRTM', locationName: 'Rotterdam' },
            dateTime: '2026-12-08T14:00:00Z',
          },
          legs: [
            {
              sequenceNumber: 1,
              transport: {
                modeOfTransport: 'VESSEL',
                vessel: {
                  vesselIMONumber: '9708679',
                  vesselName: 'MSC MAYA',
                  carrierServiceCode: 'IP2',
                },
              },
              departure: {
                location: { UNLocationCode: receipt || 'INNSA', locationName: 'Nhava Sheva' },
                dateTime: '2026-11-20T08:00:00Z',
              },
              arrival: {
                location: { UNLocationCode: delivery || 'NLRTM', locationName: 'Rotterdam' },
                dateTime: '2026-12-08T14:00:00Z',
              },
              cutOffTimes: [
                { cutOffDateTimeCode: 'VGM', cutOffDateTime: '2026-11-18T18:00:00Z' },
                { cutOffDateTimeCode: 'DOCUMENTATION', cutOffDateTime: '2026-11-17T12:00:00Z' },
              ],
            },
          ],
        },
      ]));
      return;
    }

    // Default Page 1: returns solution with Next-Page cursor
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Next-Page': 'cursor_page_2',
    });
    res.end(JSON.stringify([
      {
        solutionNumber: 101,
        placeOfReceipt: {
          facilityTypeCode: 'POTE',
          location: { UNLocationCode: receipt || 'INNSA', locationName: 'Nhava Sheva' },
          dateTime: '2026-11-10T08:00:00Z',
        },
        placeOfDelivery: {
          facilityTypeCode: 'POTE',
          location: { UNLocationCode: delivery || 'NLRTM', locationName: 'Rotterdam' },
          dateTime: '2026-11-28T14:00:00Z',
        },
        legs: [
          {
            sequenceNumber: 1,
            transport: {
              modeOfTransport: 'VESSEL',
              vessel: {
                vesselIMONumber: '9811000',
                vesselName: 'MSC GULSUN',
                carrierServiceCode: 'IP1',
              },
            },
            departure: {
              location: { UNLocationCode: receipt || 'INNSA', locationName: 'Nhava Sheva' },
              dateTime: '2026-11-10T08:00:00Z',
            },
            arrival: {
              location: { UNLocationCode: delivery || 'NLRTM', locationName: 'Rotterdam' },
              dateTime: '2026-11-28T14:00:00Z',
            },
            cutOffTimes: [
              { cutOffDateTimeCode: 'VGM', cutOffDateTime: '2026-11-08T18:00:00Z' },
              { cutOffDateTimeCode: 'DOCUMENTATION', cutOffDateTime: '2026-11-07T12:00:00Z' },
            ],
          },
        ],
      },
    ]));
    return;
  }

  // 2. Vessel Schedules
  if (pathname === '/vessel-schedules') {
    const imo = searchParams.get('vesselIMONumber') || '9811000';
    const name = searchParams.get('vesselName') || 'MSC GULSUN';
    const service = searchParams.get('carrierServiceCode') || 'IP1';
    const voyage = searchParams.get('carrierVoyageNumber') || '2401W';

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      schedules: [
        {
          carrierServiceCode: service,
          universalServiceReference: `SR-${service}-2026`,
          carrierVoyageNumber: voyage,
          universalVoyageReference: `VR-${voyage}-MSCU`,
          vesselSchedules: [
            {
              vessel: {
                vesselIMONumber: imo,
                vesselName: name,
              },
              transportCalls: [
                {
                  transportCallSequenceNumber: 1,
                  facilityTypeCode: 'POTE',
                  location: { UNLocationCode: 'INNSA', locationName: 'Nhava Sheva' },
                  timestamps: [
                    { eventClassifierCode: 'ACT', eventTypeCode: 'DEPA', eventDateTime: '2026-11-10T08:00:00Z' },
                  ],
                },
                {
                  transportCallSequenceNumber: 2,
                  facilityTypeCode: 'POTE',
                  location: { UNLocationCode: 'EGSUZ', locationName: 'Suez Canal' },
                  timestamps: [
                    { eventClassifierCode: 'EST', eventTypeCode: 'ARRI', eventDateTime: '2026-11-19T12:00:00Z' },
                    { eventClassifierCode: 'EST', eventTypeCode: 'DEPA', eventDateTime: '2026-11-19T18:00:00Z' },
                  ],
                },
                {
                  transportCallSequenceNumber: 3,
                  facilityTypeCode: 'POTE',
                  location: { UNLocationCode: 'NLRTM', locationName: 'Rotterdam' },
                  timestamps: [
                    { eventClassifierCode: 'EST', eventTypeCode: 'ARRI', eventDateTime: '2026-11-28T14:00:00Z' },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }));
    return;
  }

  // 3. Port Schedules
  if (pathname === '/port-schedules') {
    const loc = searchParams.get('UNLocationCode') || 'NLRTM';
    const date = searchParams.get('date') || '2026-11-15';

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({
      location: { UNLocationCode: loc, locationName: 'Rotterdam Port' },
      vesselSchedules: [
        {
          vessel: { vesselName: 'MSC MAYA', vesselIMONumber: '9708679' },
          isDummyVessel: false,
          carrierServiceCode: 'LION',
          carrierVoyageNumber: '2410W',
          terminal: { facilitySMDGLCode: 'ECT', facilityName: 'ECT Delta Terminal' },
          arrival: { dateTime: `${date}T06:00:00Z`, eventClassifierCode: 'EST' },
        },
        {
          vessel: { vesselName: 'FEEDER DUMMY 01', vesselIMONumber: '0000000' },
          isDummyVessel: true,
          carrierServiceCode: 'FEEDER',
          carrierVoyageNumber: 'FD001',
          terminal: { facilitySMDGLCode: 'RWG', facilityName: 'Rotterdam World Gateway' },
          departure: { dateTime: `${date}T18:00:00Z`, eventClassifierCode: 'ACT' },
        },
      ],
    }));
    return;
  }

  // 4. Operational Vessel Schedules (DCSA OVS v1.0 / v3.0)
  if (pathname === '/service-schedules') {
    const cursor = searchParams.get('cursor');
    const imo = searchParams.get('vesselIMONumber') || '9321483';
    const vslName = searchParams.get('vesselName') || 'King of the Seas';

    // Simulated 500 Server Error
    if (imo === '9999999' || searchParams.get('simulate_error') === '500') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ statusCode: 500, statusCodeText: 'MSC Internal Server Error' }));
      return;
    }

    // Simulated Empty Response
    if (imo === '0000000' || vslName === 'Ghost Ship' || searchParams.get('simulate_empty') === 'true') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
      return;
    }

    // Simulated Invalid Cursor
    if (cursor === 'invalid_cursor' || cursor === 'expired_token') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ statusCode: 400, statusCodeText: 'Bad Request', message: 'Provided cursor is invalid or expired' }));
      return;
    }

    // Page 2 cursor response
    if (cursor === 'ovs_cursor_page_2') {
      res.writeHead(200, {
        'Content-Type': 'application/json',
      });
      res.end(JSON.stringify([
        {
          carrierServiceName: 'Lion Service Loop 2',
          carrierServiceCode: 'LL2',
          universalServiceReference: 'SR99881B',
          vesselSchedules: [
            {
              vesselOperatorSMDGLinerCode: 'MSCU',
              vesselIMONumber: imo,
              vesselName: vslName,
              vesselCallSign: 'NCVV',
              isDummyVessel: false,
              transportCalls: [
                {
                  portVisitReference: 'DEHAM1122334',
                  transportCallReference: 'SR99881B-9321483-2104N-DEHAM-ACT-1-1',
                  carrierImportVoyageNumber: '2104N',
                  location: {
                    locationName: 'Port of Hamburg',
                    locationType: 'UNLO',
                    UNLocationCode: 'DEHAM'
                  },
                  statusCodes: [],
                  timestamps: [
                    {
                      eventTypeCode: 'ARRI',
                      eventClassifierCode: 'PLN',
                      eventDateTime: '2026-11-28T14:00:00.0000000+01:00'
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]));
      return;
    }

    // Initial search response
    res.setHeader('Next-Page', 'ovs_cursor_page_2');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([
      {
        carrierServiceName: 'Great Lion Service',
        carrierServiceCode: 'FE1',
        universalServiceReference: 'SR12345A',
        vesselSchedules: [
          {
            vesselOperatorSMDGLinerCode: 'MSCU',
            vesselIMONumber: imo,
            mmsiNumber: '278111222',
            vesselName: vslName,
            vesselCallSign: 'NCVV',
            isDummyVessel: false,
            transportCalls: [
              {
                portVisitReference: 'NLAMS1234589',
                transportCallReference: 'SR11111X-9321483-2107W-NLAMS-ACT-1-1',
                carrierImportVoyageNumber: '2103N',
                carrierExportVoyageNumber: '2103S',
                universalImportVoyageReference: '2103N',
                universalExportVoyageReference: '2103N',
                location: {
                  locationName: 'Port of Amsterdam',
                  locationType: 'UNLO',
                  UNLocationCode: 'NLAMS'
                },
                statusCodes: [
                  'OMIT'
                ],
                timestamps: [
                  {
                    eventTypeCode: 'ARRI',
                    eventClassifierCode: 'ACT',
                    eventDateTime: '2026-11-15T10:15:30.0000000+00:00',
                    delayReasonCodes: [
                      'WEA'
                    ],
                    changeRemark: 'Bad weather'
                  },
                  {
                    eventTypeCode: 'DEPA',
                    eventClassifierCode: 'EST',
                    eventDateTime: '2026-11-16T18:00:00.0000000+00:00'
                  }
                ]
              },
              {
                portVisitReference: 'NLRTM9988776',
                transportCallReference: 'SR11111X-9321483-2107W-NLRTM-FACS-1-2',
                carrierImportVoyageNumber: '2103N',
                location: {
                  locationName: 'Rotterdam World Gateway',
                  locationType: 'FACS',
                  UNLocationCode: 'NLRTM',
                  facilitySMDGCode: 'RWG'
                },
                statusCodes: [],
                timestamps: [
                  {
                    eventTypeCode: 'BERTH',
                    eventClassifierCode: 'PLN',
                    eventDateTime: '2026-11-20T08:00:00.0000000+01:00'
                  }
                ]
              }
            ]
          }
        ]
      }
    ]));
    return;
  }

  // 5. MSC DCSA Just-in-Time (JIT) API v1.0 — Port Call Operational Events
  const isJitEvents = pathname.match(/(?:^\/v\d+\/Jit\/events|^\/Jit\/v\d+\/events|^\/jit\/events|\/events$)/i);
  if (isJitEvents && req.method === 'GET') {
    const cursor = searchParams.get('cursor');
    const imo = searchParams.get('vesselIMONumber') || '9839272';
    const unloc = searchParams.get('unLocationCode') || 'BEANR';
    const simulateError = searchParams.get('simulate_error') || req.headers['x-simulate-error'];
    const simulateEmpty = searchParams.get('simulate_empty');

    if (simulateError === '500') {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ title: 'Internal Server Error', status: 500, detail: 'MSC JIT APIM Gateway Error' }));
      return;
    }
    if (simulateError === '401') {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ title: 'Unauthorized', status: 401, detail: 'Invalid or missing Ocp-Apim-Subscription-Key' }));
      return;
    }
    if (simulateError === '429') {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ title: 'Too Many Requests', status: 429, detail: 'Rate limit exceeded' }));
      return;
    }
    if (simulateEmpty === 'true' || imo === '0000000') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([]));
      return;
    }

    if (cursor === 'invalid_cursor') {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ title: 'Bad Request', status: 400, detail: 'Invalid or expired cursor token' }));
      return;
    }

    // Page 2 response for cursor pagination
    if (cursor === 'jit_cursor_page_2') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify([
        {
          eventId: 'evt-jit-002',
          eventCreatedDateTime: '2026-11-03T09:00:00Z',
          eventType: 'OPERATIONS',
          eventClassifierCode: 'PLN',
          eventDateTime: '2026-11-03T14:00:00+01:00',
          operationsEventTypeCode: 'STRT',
          publisherRole: 'TERMINAL_OPERATOR',
          publisher: { publisherName: 'Antwerp PSA' },
          eventLocation: {
            UNLocationCode: unloc,
            locationName: 'Antwerp PSA Noordzee',
            facilitySMDGCode: 'PSA913',
            facilityTypeCode: 'BRTH',
            berthLocation: 'Quay 913',
          },
          transportCall: {
            transportCallID: 'tc-jit-992',
            carrierServiceCode: 'LION',
            carrierExportVoyageNumber: '2411W',
            vessel: {
              vesselIMONumber: imo,
              vesselName: 'MSC ISABELLA',
              vesselFlag: 'PA',
              vesselCallSign: '3FDA2',
            },
          },
          extensionsMsc: {
            ucId: 881204,
            routing: {
              previousPortCode: 'NLRTM',
              nextPortCode: 'FRLEH',
            },
            move: {
              moveDischargeFull: 800,
              moveDischargeEmpty: 50,
              moveLoadFull: 1200,
              moveLoadEmpty: 40,
              moveRestowFull: 5,
              moveRestowEmpty: 0,
            },
            terminal: {
              terminalName: 'Noordzee Terminal',
              mscTerminalCode: 'NZT913',
            },
            isFakeCall: false,
          },
        },
      ]));
      return;
    }

    // Initial JIT events response with Next-Page cursor header
    res.setHeader('Current-Page', 'eyJvZmZzZXQiOjB9');
    res.setHeader('Next-Page', 'jit_cursor_page_2');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([
      {
        eventId: 'evt-jit-001',
        eventCreatedDateTime: '2026-11-03T07:15:00Z',
        eventType: 'OPERATIONS',
        eventClassifierCode: 'ACT',
        eventDateTime: '2026-11-03T08:30:00+01:00',
        operationsEventTypeCode: 'ARRI',
        publisherRole: 'TERMINAL_OPERATOR',
        publisher: { publisherName: 'Antwerp PSA' },
        eventLocation: {
          UNLocationCode: unloc,
          locationName: 'Antwerp Noordzee',
          facilitySMDGCode: 'PSA913',
          facilityTypeCode: 'BRTH',
          berthLocation: 'Quay 913',
        },
        transportCall: {
          transportCallID: 'tc-jit-991',
          transportCallReference: 'TCR-ANR-01',
          portVisitReference: 'PVR-0081',
          carrierServiceCode: 'LION',
          carrierExportVoyageNumber: '2411W',
          vessel: {
            vesselIMONumber: imo,
            vesselName: 'MSC ISABELLA',
            vesselFlag: 'PA',
            vesselCallSign: '3FDA2',
          },
        },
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
          },
          operatedBy: {
            vesselOperator: 'MSC Mediterranean Shipping Company',
          },
          pilotOnBoardTimeStamp: {
            piloteOnBoard: '2026-11-03T06:45:00+01:00',
          },
          callStatus: {
            statusCode: 'CONFIRMED',
            description: 'Berth Confirmed',
          },
          vesselDraft: {
            draftOnArrivalForward: 14.5,
            draftOnArrivalAfter: 15.2,
            airDraftAtArrivalInMeter: 48.0,
            draftOnDepartureForward: 13.8,
            draftOnDepartureAfter: 14.6,
            airDraftAtDepartureInMeter: 49.2,
          },
          isFakeCall: false,
        },
      },
    ]));
    return;
  }

  // 6. MSC DCSA Just-in-Time (JIT) API v1.0 — Latest Port Events
  const isJitLatest = pathname.match(/(?:^\/v\d+\/Jit\/last|^\/Jit\/v\d+\/last|^\/jit\/last|^\/last)\/([A-Za-z0-9]+)$/i);
  if (isJitLatest && req.method === 'GET') {
    const portCode = isJitLatest[1] || 'BEANR';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([
      {
        eventId: `evt-port-${portCode}-01`,
        eventCreatedDateTime: '2026-11-03T06:00:00Z',
        eventType: 'OPERATIONS',
        eventClassifierCode: 'ACT',
        eventDateTime: '2026-11-03T07:00:00+01:00',
        operationsEventTypeCode: 'PBTH',
        publisherRole: 'PORT_AUTHORITY',
        publisher: { publisherName: 'Port Operations Pilotage' },
        eventLocation: {
          UNLocationCode: portCode,
          locationName: `${portCode} Marine Terminal`,
          facilityTypeCode: 'PBTH',
          berthLocation: 'Pilot Station Alpha',
        },
        transportCall: {
          transportCallID: `tc-${portCode}-01`,
          carrierServiceCode: 'LION',
          vessel: {
            vesselIMONumber: '9839272',
            vesselName: 'MSC ISABELLA',
            vesselFlag: 'PA',
          },
        },
        extensionsMsc: {
          ucId: 771201,
          callStatus: { statusCode: 'IN_PROGRESS', description: 'Pilot Boarded' },
          isFakeCall: false,
        },
      },
      {
        eventId: `evt-port-${portCode}-02`,
        eventCreatedDateTime: '2026-11-03T07:30:00Z',
        eventType: 'OPERATIONS',
        eventClassifierCode: 'EST',
        eventDateTime: '2026-11-03T08:30:00+01:00',
        operationsEventTypeCode: 'ARRI',
        publisherRole: 'TERMINAL_OPERATOR',
        publisher: { publisherName: 'PSA Noordzee' },
        eventLocation: {
          UNLocationCode: portCode,
          locationName: `${portCode} Container Terminal`,
          facilityTypeCode: 'BRTH',
          berthLocation: 'Berth 913',
        },
        transportCall: {
          transportCallID: `tc-${portCode}-02`,
          carrierServiceCode: 'LION',
          vessel: {
            vesselIMONumber: '9839272',
            vesselName: 'MSC ISABELLA',
            vesselFlag: 'PA',
          },
        },
        extensionsMsc: {
          ucId: 771202,
          callStatus: { statusCode: 'CONFIRMED', description: 'All Fast' },
          isFakeCall: false,
        },
      },
    ]));
    return;
  }

  // 7. MSC DCSA Just-in-Time (JIT) API v1.0 — Timestamp Submission (POST)
  const isJitTimestamps = pathname.match(/(?:^\/v\d+\/Jit\/timestamps|^\/Jit\/v\d+\/timestamps|^\/jit\/timestamps|\/timestamps$)/i);
  if (isJitTimestamps && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      let parsed = {};
      try {
        parsed = JSON.parse(body || '{}');
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ title: 'Bad Request', status: 400, detail: 'Invalid JSON payload in timestamp submission' }));
        return;
      }

      const simulateError = searchParams.get('simulate_error') || req.headers['x-simulate-error'] || parsed.simulate_error;

      // 504 Ambiguous Timeout simulation
      if (simulateError === '504' || req.headers['x-simulate-timeout'] === 'true') {
        res.writeHead(504, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ title: 'Gateway Timeout', status: 504, detail: 'MSC upstream gateway timed out while processing timestamp' }));
        return;
      }

      // 400 Bad Request simulation
      if (simulateError === '400' || !parsed.vesselImoNumber || !parsed.unLocationCode || !parsed.eventDateTime) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ title: 'Bad Request', status: 400, detail: 'Missing mandatory DCSA timestamp parameters (vesselImoNumber, unLocationCode, eventDateTime)' }));
        return;
      }

      // 10-minute duplicate suppression check
      const subKey = `${parsed.vesselImoNumber}:${parsed.unLocationCode}:${parsed.operationsEventTypeCode || 'ARRI'}:${parsed.eventClassifierCode || 'ACT'}:${parsed.eventDateTime}`;
      const now = Date.now();
      const lastTime = recentJitSubmissions.get(subKey);

      if (lastTime && (now - lastTime) < 600000) {
        res.writeHead(409, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          title: 'Conflict',
          status: 409,
          detail: `A matching operational timestamp for vessel ${parsed.vesselImoNumber} at ${parsed.unLocationCode} was already submitted recently (within 10 minutes).`,
          code: 'DUPLICATE_SUBMISSION',
        }));
        return;
      }

      // Record submission in memory
      recentJitSubmissions.set(subKey, now);

      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        submission_id: `sub_msc_jit_${Date.now()}`,
        status_code: 201,
        status: 'CONFIRMED',
        message: 'Operational milestone accepted and recorded by MSC gateway',
      }));
    });
    return;
  }

  // Fallback
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Endpoint Not Found on Mock MSC Server' }));
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[Mock MSC Server] Listening on http://127.0.0.1:${PORT}`);
});
