import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api-base-url';
import { Insight } from '../models/insight';
import { InsightsApi, insightsErrorMessage, toAvailableDeals } from './insight-api';

describe('InsightsApi', () => {
  const BASE_URL = 'http://backend.test';
  const EXTRACTIONS_ENDPOINT = `${BASE_URL}/extractions`; // POST
  const SAVED_ENDPOINT = `${BASE_URL}/transcriptions/job-53`; // GET
  const INSIGHTS_ENDPOINT = `${BASE_URL}/transcriptions/job-53/insights`; // PUT
  const OK = { status: 200, statusText: 'OK' };

  let api: InsightsApi;
  let httpMock: HttpTestingController;

  function setup(baseUrl: string = BASE_URL): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: baseUrl },
      ],
    });
    api = TestBed.inject(InsightsApi);
    httpMock = TestBed.inject(HttpTestingController);
  }

  function collect<T>(source: Observable<T>) {
    const next = vi.fn();
    const error = vi.fn();
    source.subscribe({ next, error });
    return { next, error };
  }

  const backendResponse = () => ({
    actionPoints: [{ title: 'an action point from the backend', description: 'd' }],
    tasks: [
      {
        title: 'a task from the backend',
        description: 'd',
        assignee: 'Mario',
        dueDate: '2026-12-10',
        priority: 'HIGH',
      },
    ],
    language: 'en',
    model: 'test',
  });

  const statusBody = (r: { actionPoints: unknown[]; tasks: unknown[] }) => ({
    jobId: 'job-53',
    status: 'DONE',
    transcript: 't',
    ...r,
  });
  const noInsights = () => statusBody({ actionPoints: [], tasks: [] });

  const expectedInsights = (): Insight[] => [
    {
      id: 'action-point-0',
      type: 'ACTION_POINT',
      text: 'an action point from the backend',
      description: 'd',
    },
    {
      id: 'task-0',
      type: 'TASK',
      text: 'a task from the backend',
      description: 'd',
      assignee: 'Mario',
      dueDate: '2026-12-10',
      priority: 'HIGH',
    },
  ];

  beforeEach(() => setup());

  afterEach(() => httpMock.verify());

  it('converts only distinct HubSpot deals with valid ids and names', () => {
    const deal = (dealId: string, dealName: string | null) => ({
      dealId,
      dealName,
      dealStage: 'open',
    });
    expect(
      toAvailableDeals([
        deal('101', ' Acme '),
        deal('101', 'Duplicate'),
        deal('202', null),
        deal('', 'No id'),
        deal('303', ' '),
        deal('404', 'a'.repeat(256)),
        deal('9'.repeat(256), 'Long id'),
      ]),
    ).toEqual([{ id: '101', name: 'Acme' }]);
    expect(
      toAvailableDeals(Array.from({ length: 501 }, (_, i) => deal(String(i), 'Acme'))),
    ).toHaveLength(500);
  });

  it('requests a suggestion without a transcript id and exposes only the matched deal', () => {
    const result = collect(api.suggestDeal('Transcript', [{ id: '101', name: 'Acme' }]));
    const request = httpMock.expectOne({ method: 'POST', url: EXTRACTIONS_ENDPOINT });
    expect(request.request.body).toEqual({
      transcript: 'Transcript',
      availableDeals: [{ id: '101', name: 'Acme' }],
    });
    request.flush({ ...backendResponse(), suggestedDeal: { dealId: '101', dealName: 'Acme' } });
    expect(result.next).toHaveBeenCalledWith({ dealId: '101', dealName: 'Acme' });
  });

  describe('processInsights', () => {
    it('POSTs the untouched text and maps every field of the backend response', () => {
      const result = collect(api.processInsights('  testo con spazi  \n'));

      const request = httpMock.expectOne(EXTRACTIONS_ENDPOINT);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ transcript: '  testo con spazi  \n' });
      request.flush(backendResponse());

      expect(result.next).toHaveBeenCalledWith({
        items: expectedInsights(),
        suggestedDeal: null,
        requestedSuggestion: false,
      });
    });

    it('sends the transcript id when given, so the backend saves the extraction', () => {
      api.processInsights('Trascrizione.', 'job-53').subscribe();

      const request = httpMock.expectOne(EXTRACTIONS_ENDPOINT);
      expect(request.request.body).toEqual({ transcript: 'Trascrizione.', transcriptId: 'job-53' });
      request.flush(backendResponse());
    });

    it('propagates HTTP errors as HttpErrorResponse', () => {
      const result = collect(api.processInsights('Trascrizione.'));

      httpMock
        .expectOne(EXTRACTIONS_ENDPOINT)
        .flush(null, { status: 502, statusText: 'Bad Gateway' });

      expect(result.next).not.toHaveBeenCalled();
      const error = result.error.mock.calls[0][0];
      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect(error.status).toBe(502);
    });
  });

  describe('loadSaved', () => {
    it('GETs the transcription and maps the saved insights', () => {
      const result = collect(api.loadSaved('job-53'));

      const request = httpMock.expectOne(SAVED_ENDPOINT);
      expect(request.request.method).toBe('GET');
      request.flush(statusBody(backendResponse()));

      expect(result.next).toHaveBeenCalledWith(expectedInsights());
    });

    it('emits null when there are no saved insights', () => {
      const result = collect(api.loadSaved('job-53'));

      httpMock.expectOne(SAVED_ENDPOINT).flush(noInsights());

      expect(result.next).toHaveBeenCalledWith(null);
    });

    it.each([
      { status: 404, statusText: 'Not Found' },
      { status: 500, statusText: 'Internal Server Error' },
    ])('emits null instead of failing on HTTP $status', ({ status, statusText }) => {
      const result = collect(api.loadSaved('job-53'));

      httpMock.expectOne(SAVED_ENDPOINT).flush(null, { status, statusText });

      expect(result.next).toHaveBeenCalledWith(null);
      expect(result.error).not.toHaveBeenCalled();
    });
  });

  describe('saveInsights', () => {
    const items = (): Insight[] => [
      { id: 'a', type: 'ACTION_POINT', text: 'ap con descrizione', description: 'dettagli' },
      { id: 'b', type: 'ACTION_POINT', text: 'ap solo titolo' },
      {
        id: 'c',
        type: 'TASK',
        text: 'task completo',
        description: 'd',
        assignee: 'Mario',
        dueDate: '2026-12-10',
        priority: 'HIGH',
      },
      { id: 'd', type: 'TASK', text: 'task solo titolo' },
    ];

    it('PUTs action points and tasks separately, with null for missing fields and no local ids', () => {
      api.saveInsights('job-53', items()).subscribe();

      const request = httpMock.expectOne(INSIGHTS_ENDPOINT);
      expect(request.request.method).toBe('PUT');
      expect(request.request.body).toEqual({
        actionPoints: [
          { title: 'ap con descrizione', description: 'dettagli' },
          { title: 'ap solo titolo', description: null },
        ],
        tasks: [
          {
            title: 'task completo',
            description: 'd',
            assignee: 'Mario',
            dueDate: '2026-12-10',
            priority: 'HIGH',
          },
          {
            title: 'task solo titolo',
            description: null,
            assignee: null,
            dueDate: null,
            priority: null,
          },
        ],
      });
      request.flush(null, OK);
    });

    it('sends empty lists when the user deleted every insight', () => {
      api.saveInsights('job-53', []).subscribe();

      const request = httpMock.expectOne(INSIGHTS_ENDPOINT);
      expect(request.request.body).toEqual({ actionPoints: [], tasks: [] });
      request.flush(null, OK);
    });

    it('propagates HTTP errors', () => {
      const result = collect(api.saveInsights('job-53', []));

      httpMock.expectOne(INSIGHTS_ENDPOINT).flush(null, { status: 400, statusText: 'Bad Request' });

      expect(result.error.mock.calls[0][0]).toBeInstanceOf(HttpErrorResponse);
    });
  });

  describe('loadOrExtract', () => {
    const post = () => ({ method: 'POST', url: EXTRACTIONS_ENDPOINT });

    it('returns the saved insights without extracting again', () => {
      const result = collect(api.loadOrExtract('job-53', 'Trascrizione.'));

      httpMock.expectOne(SAVED_ENDPOINT).flush(statusBody(backendResponse()));

      httpMock.expectNone(post());
      expect(result.next).toHaveBeenCalledWith({
        items: expectedInsights(),
        suggestedDeal: null,
        requestedSuggestion: false,
      });
    });

    it('extracts, with text and transcript id, when nothing is saved', () => {
      const result = collect(api.loadOrExtract('job-53', 'Trascrizione.'));

      httpMock.expectOne(SAVED_ENDPOINT).flush(noInsights());

      const extraction = httpMock.expectOne(post());
      expect(extraction.request.body).toEqual({
        transcript: 'Trascrizione.',
        transcriptId: 'job-53',
      });
      extraction.flush(backendResponse());

      expect(result.next).toHaveBeenCalledWith({
        items: expectedInsights(),
        suggestedDeal: null,
        requestedSuggestion: false,
      });
    });

    it('extracts anyway when the lookup fails', () => {
      const result = collect(api.loadOrExtract('job-53', 'Trascrizione.'));

      httpMock.expectOne(SAVED_ENDPOINT).flush(null, { status: 404, statusText: 'Not Found' });
      httpMock.expectOne(post()).flush(backendResponse());

      expect(result.next).toHaveBeenCalledWith({
        items: expectedInsights(),
        suggestedDeal: null,
        requestedSuggestion: false,
      });
      expect(result.error).not.toHaveBeenCalled();
    });

    it('propagates an extraction failure', () => {
      const result = collect(api.loadOrExtract('job-53', 'Trascrizione.'));

      httpMock.expectOne(SAVED_ENDPOINT).flush(noInsights());
      httpMock.expectOne(post()).flush(null, { status: 429, statusText: 'Too Many Requests' });

      expect(result.next).not.toHaveBeenCalled();
      expect(result.error.mock.calls[0][0].status).toBe(429);
    });
  });
});

describe('InsightsApi base url', () => {
  it.each(['http://backend.test/', 'http://backend.test///'])(
    'ignores trailing slashes in %s',
    (baseUrl) => {
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: API_BASE_URL, useValue: baseUrl },
        ],
      });
      const api = TestBed.inject(InsightsApi);
      const httpMock = TestBed.inject(HttpTestingController);

      api.processInsights('t').subscribe();
      api.loadSaved('job-53').subscribe();
      api.saveInsights('job-53', []).subscribe();

      httpMock.expectOne({ method: 'POST', url: 'http://backend.test/extractions' }).flush({});
      httpMock
        .expectOne({ method: 'GET', url: 'http://backend.test/transcriptions/job-53' })
        .flush({});
      httpMock
        .expectOne({ method: 'PUT', url: 'http://backend.test/transcriptions/job-53/insights' })
        .flush(null);
      httpMock.verify();
    },
  );
});

describe('insightsErrorMessage', () => {
  const GENERIC = 'Impossibile estrarre gli action points e/o i task.';

  it.each([
    { status: 400, message: 'La trascrizione non è valida o è troppo lunga.' },
    { status: 404, message: 'Trascrizione non trovata.' },
    { status: 429, message: 'Troppe richieste di estrazione, riprova tra poco.' },
    { status: 502, message: 'Il servizio non è disponibile.' },
    { status: 0, message: "Errore di rete durante l'estrazione degli action point e task." },
  ])('returns a specific message for HTTP status $status', ({ status, message }) => {
    expect(insightsErrorMessage(new HttpErrorResponse({ status }))).toBe(message);
  });

  it.each([
    { label: 'HTTP 500', error: new HttpErrorResponse({ status: 500 }) },
    { label: 'a plain Error', error: new Error('boom') },
    { label: 'null', error: null },
  ])('returns the generic message for $label', ({ error }) => {
    expect(insightsErrorMessage(error)).toBe(GENERIC);
  });
});
