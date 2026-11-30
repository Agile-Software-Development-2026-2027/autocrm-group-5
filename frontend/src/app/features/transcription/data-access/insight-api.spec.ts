import { TestBed } from '@angular/core/testing';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable } from 'rxjs';
import { API_BASE_URL } from '../../../core/config/api-base-url';
import { Insight } from '../models/insight';
import { InsightsApi, insightsErrorMessage } from './insight-api';

describe('InsightsApi', () => {
  const BASE_URL = 'http://backend.test';
  const ENDPOINT = `${BASE_URL}/api/other/job-53`;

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
    api.USE_MOCK = false;
    httpMock = TestBed.inject(HttpTestingController);
  }

  function collect(source: Observable<Insight[]>) {
    const next = vi.fn();
    const error = vi.fn();
    const complete = vi.fn();
    const subscription = source.subscribe({ next, error, complete });
    return { next, error, complete, subscription };
  }

  const backendInsights = (): Insight[] => [
    { id: 'a', type: 'TASK', text: 'un task dal backend' },
    { id: 'b', type: 'ACTION_POINT', text: 'un action point dal backend' },
  ];

  describe('processInsights', () => {
    beforeEach(() => {
      setup();
    });

    afterEach(() => {
      httpMock.verify();
    });

    it('POSTs the text to the endpoint of the given transcription', () => {
      api.processInsights('job-53', 'Testo della trascrizione.').subscribe();

      const request = httpMock.expectOne(ENDPOINT);
      expect(request.request.method).toBe('POST');
      expect(request.request.body).toEqual({ text: 'Testo della trascrizione.' });
      request.flush([]);
    });

    it('sends the text untouched, without edit it', () => {
      api.processInsights('job-53', '  testo con spazi  \n').subscribe();

      const request = httpMock.expectOne(ENDPOINT);
      expect(request.request.body).toEqual({ text: '  testo con spazi  \n' });
      request.flush([]);
    });

    it('emits the insights returned by the backend and completes', () => {
      const result = collect(api.processInsights('job-53', 'Trascrizione.'));

      httpMock.expectOne(ENDPOINT).flush(backendInsights());

      expect(result.next).toHaveBeenCalledTimes(1);
      expect(result.next).toHaveBeenCalledWith(backendInsights());
      expect(result.complete).toHaveBeenCalledTimes(1);
      expect(result.error).not.toHaveBeenCalled();
    });

    it('emits an empty list when the backend finds no insights', () => {
      const result = collect(api.processInsights('job-53', 'Trascrizione.'));

      httpMock.expectOne(ENDPOINT).flush([]);

      expect(result.next).toHaveBeenCalledWith([]);
    });

    it('does not send the request until it is subscribed to', () => {
      api.processInsights('job-53', 'Trascrizione.');

      httpMock.expectNone(ENDPOINT);
    });

    it('cancels the HTTP request when the subscriber leaves', () => {
      const result = collect(api.processInsights('job-53', 'Trascrizione.'));
      const request = httpMock.expectOne(ENDPOINT);

      result.subscription.unsubscribe();

      expect(request.cancelled).toBe(true);
    });

    it.each([
      { status: 404, statusText: 'Not Found' },
      { status: 500, statusText: 'Internal Server Error' },
      { status: 502, statusText: 'Bad Gateway' },
    ])('propagates an HTTP $status as an HttpErrorResponse', ({ status, statusText }) => {
      const result = collect(api.processInsights('job-53', 'Trascrizione.'));

      httpMock.expectOne(ENDPOINT).flush(null, { status, statusText });

      expect(result.next).not.toHaveBeenCalled();
      expect(result.error).toHaveBeenCalledTimes(1);
      const error = result.error.mock.calls[0][0];
      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect(error.status).toBe(status);
    });

    it('propagates a network failure as an HttpErrorResponse with status 0', () => {
      const result = collect(api.processInsights('job-53', 'Trascrizione.'));

      httpMock.expectOne(ENDPOINT).error(new ProgressEvent('error'));

      const error = result.error.mock.calls[0][0];
      expect(error).toBeInstanceOf(HttpErrorResponse);
      expect(error.status).toBe(0);
    });
  });

  describe('base url', () => {
    afterEach(() => {
      httpMock.verify();
    });

    it.each(['http://backend.test/', 'http://backend.test///'])(
      'ignores trailing slashes in %s',
      (baseUrl) => {
        setup(baseUrl);

        api.processInsights('job-53', 'Trascrizione.').subscribe();

        httpMock.expectOne(ENDPOINT).flush([]);
      },
    );
  });
});

describe('insightsErrorMessage', () => {
  const GENERIC = 'Impossibile estrarre gli action points e/o i task.';

  it.each([
    {
      status: 404,
      message: 'Action points e/o task non trovati per questa trascrizione.',
    },
    { status: 502, message: 'Il servizio non è disponibile.' },
    {
      status: 0,
      message: "Errore di rete durante l'estrazione degli action point e task.",
    },
  ])('returns a specific message for HTTP status $status', ({ status, message }) => {
    expect(insightsErrorMessage(new HttpErrorResponse({ status }))).toBe(message);
  });

  it.each([
    { label: 'HTTP 400', error: new HttpErrorResponse({ status: 400 }) },
    { label: 'HTTP 401', error: new HttpErrorResponse({ status: 401 }) },
    { label: 'HTTP 500', error: new HttpErrorResponse({ status: 500 }) },
    { label: 'HTTP 503', error: new HttpErrorResponse({ status: 503 }) },
    { label: 'a plain Error', error: new Error('boom') },
    { label: 'a string', error: 'qualcosa è andato storto' },
    { label: 'null', error: null },
    { label: 'undefined', error: undefined },
  ])('returns the generic message for $label', ({ error }) => {
    expect(insightsErrorMessage(error)).toBe(GENERIC);
  });
});
