import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { createAppRoutes } from '../../../../app.routes';
import { API_BASE_URL } from '../../../../core/config/api-base-url';
import { TranscriptApprovalApi } from '../../data-access/transcript-approval-api';
import { TranscriptionSession } from '../../data-access/transcription-session';
import { HubSpotDeal } from '../../models/transcript-approval';
import { TranscriptReviewPage } from './transcript-review-page';
import { InsightsApi } from '../../data-access/insight-api';
import { of } from 'rxjs';

describe('SCRUM-77 Review actions — mocked HTTP only', () => {
  const endpoint = '/api/hubspot/sync';
  const dealsEndpoint = '/api/hubspot/deals';
  const deals = [
    { dealId: '101', dealName: 'Acme', dealStage: 'qualifiedtobuy' },
    { dealId: '202', dealName: null, dealStage: null },
  ];
  const suggestionDeals = [...deals, { dealId: '303', dealName: 'Another deal', dealStage: null }];
  const extractions = '/api/extractions';
  const savedInsights = '/api/transcriptions/job-77';
  const originalText = 'Testo originale ricevuto dal backend.';
  const acme = { dealId: '101', dealName: 'Acme' };
  let harness: RouterTestingHarness;
  let http: HttpTestingController;
  let session: TranscriptionSession;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(createAppRoutes(true)),
        { provide: API_BASE_URL, useValue: '/api' },
        {
          provide: InsightsApi,
          useValue: {
            loadOrExtract: vi
              .fn()
              .mockReturnValue(of({ items: [], suggestedDeal: null, requestedSuggestion: true })),
            processInsights: vi
              .fn()
              .mockReturnValue(of({ items: [], suggestedDeal: null, requestedSuggestion: true })),
            saveInsights: vi.fn().mockReturnValue(of(undefined)),
          },
        },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    session = TestBed.inject(TranscriptionSession);
    session.setTranscript({ id: 'job-77', text: originalText });
    harness = await RouterTestingHarness.create('/transcript-review');
    flushDeals();
  });

  afterEach(() => {
    harness.fixture.destroy();
    http.verify();
  });

  function element(): HTMLElement {
    return harness.routeNativeElement!;
  }

  function textarea(): HTMLTextAreaElement {
    return element().querySelector('textarea')!;
  }

  function dealInput(): HTMLInputElement {
    return element().querySelector('#review-deal-code')!;
  }

  function dealSelect(): HTMLSelectElement {
    return element().querySelector('#review-deal-select')!;
  }

  function dealListStatus(): string | null {
    return element().querySelector('#deal-list-status')!.textContent;
  }

  function flushDeals(response: HubSpotDeal[] = deals): void {
    http.expectOne({ method: 'GET', url: dealsEndpoint }).flush(response);
    harness.detectChanges();
  }

  async function reopenReview(): Promise<void> {
    await harness.navigateByUrl('/audio-upload');
    await harness.navigateByUrl('/transcript-review');
  }

  function approveButton(): HTMLButtonElement {
    return element().querySelector('button[type="submit"]')!;
  }

  function discardButton(): HTMLButtonElement {
    return Array.from(element().querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'Discard',
    )!;
  }

  function setDealCode(value: string): void {
    dealInput().value = value;
    dealInput().dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
  }

  function selectDeal(dealId: string): void {
    dealSelect().value = dealId;
    dealSelect().dispatchEvent(new Event('change', { bubbles: true }));
    harness.detectChanges();
  }

  function editText(value: string): void {
    textarea().value = value;
    textarea().dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
  }

  function submit(): void {
    element()
      .querySelector('form')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();
  }

  async function reopenWithRealInsights(): Promise<void> {
    const mock = TestBed.inject(InsightsApi);
    const real = TestBed.runInInjectionContext(() => new InsightsApi());
    vi.mocked(mock.loadOrExtract).mockImplementation(real.loadOrExtract.bind(real));
    vi.mocked(mock.processInsights).mockImplementation(real.processInsights.bind(real));
    mock.suggestDeal = real.suggestDeal.bind(real);
    vi.mocked(mock.saveInsights).mockImplementation(real.saveInsights.bind(real));
    await reopenReview();
  }

  function applyButton(): HTMLButtonElement | null {
    return element().querySelector('.suggested-deal button');
  }

  function extractionResponse(suggestedDeal = acme, title = 'Action point generato') {
    return { actionPoints: [{ title, description: null }], tasks: [], suggestedDeal };
  }

  it('uses the ordinary extraction for the suggestion and applies it without syncing', async () => {
    await reopenWithRealInsights();
    flushDeals(suggestionDeals);
    http.expectOne({ method: 'GET', url: savedInsights }).flush({ actionPoints: [], tasks: [] });
    const extraction = http.expectOne({ method: 'POST', url: extractions });
    expect(extraction.request.body).toEqual({
      transcript: originalText,
      transcriptId: 'job-77',
      availableDeals: [
        { id: '101', name: 'Acme' },
        { id: '303', name: 'Another deal' },
      ],
    });
    extraction.flush(extractionResponse());
    harness.detectChanges();

    expect(dealSelect().value).toBe('');
    expect(dealInput().value).toBe('');
    expect(element().querySelector('.suggested-deal')?.textContent).toContain('Acme');
    applyButton()!.click();
    harness.detectChanges();
    expect(dealSelect().value).toBe('101');
    expect(dealInput().value).toBe('101');
    http.expectNone(extractions);
    http.expectNone(endpoint);
    selectDeal('202');
    expect(dealInput().value).toBe('202');
    setDealCode('manual-code');
    expect(dealSelect().value).toBe('');
    expect(dealInput().value).toBe('manual-code');

    submit();
    const approval = http.expectOne(endpoint);
    expect(applyButton()?.disabled).toBe(true);
    approval.flush({ status: 'success' });
  });

  it('keeps saved and edited insights when the suggestion arrives later', async () => {
    await reopenWithRealInsights();
    http
      .expectOne({ method: 'GET', url: savedInsights })
      .flush(extractionResponse(acme, 'Salvato'));
    harness.detectChanges();
    expect(element().textContent).toContain('Salvato');
    http.expectNone(extractions);
    flushDeals();
    const suggestion = http.expectOne({ method: 'POST', url: extractions });
    expect(suggestion.request.body).not.toHaveProperty('transcriptId');

    const preview = harness.routeDebugElement!.query(
      By.css('app-insights-preview'),
    ).componentInstance;
    preview.insightsChange.emit([{ id: 'edited', text: 'Modificato', type: 'ACTION_POINT' }]);
    http.expectOne({ method: 'PUT', url: savedInsights + '/insights' }).flush(null);
    suggestion.flush(extractionResponse(acme, 'Risultato da ignorare'));
    harness.detectChanges();
    expect(element().textContent).toContain('Modificato');
    expect(element().textContent).not.toContain('Risultato da ignorare');
    expect(applyButton()).not.toBeNull();
    http.expectNone(savedInsights + '/insights');
  });

  it.each(['null', 'unknown', 'error'])(
    'leaves manual selection available for a %s suggestion',
    async (outcome) => {
      await reopenWithRealInsights();
      flushDeals();
      http.expectOne(savedInsights).flush(extractionResponse());
      const suggestion = http.expectOne(extractions);
      if (outcome === 'error') {
        suggestion.flush(null, { status: 502, statusText: 'Bad Gateway' });
      } else {
        suggestion.flush({
          ...extractionResponse(),
          suggestedDeal: outcome === 'null' ? null : { dealId: '999', dealName: 'Unknown' },
        });
      }
      harness.detectChanges();
      expect(applyButton()).toBeNull();
      expect(element().textContent).toContain('Action point generato');
      selectDeal('101');
      expect(dealInput().value).toBe('101');
      http.expectNone(extractions);
    },
  );

  it('starts ordinary extraction before the deal list resolves and handles a catalog failure', async () => {
    await reopenWithRealInsights();
    http.expectOne(savedInsights).flush({ actionPoints: [], tasks: [] });
    const extraction = http.expectOne(extractions);
    expect(extraction.request.body).toEqual({ transcript: originalText, transcriptId: 'job-77' });
    extraction.flush(extractionResponse());
    http.expectOne(dealsEndpoint).flush(null, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(applyButton()).toBeNull();
    expect(element().textContent).toContain('Action point generato');
    setDealCode('manual-code');
    expect(dealInput().value).toBe('manual-code');
    http.expectNone(extractions);
  });

  it('requests only the suggestion when the catalog arrives after ordinary extraction', async () => {
    await reopenWithRealInsights();
    http.expectOne(savedInsights).flush({ actionPoints: [], tasks: [] });
    const extraction = http.expectOne(extractions);
    expect(extraction.request.body).toEqual({ transcript: originalText, transcriptId: 'job-77' });
    extraction.flush(extractionResponse());
    harness.detectChanges();
    expect(applyButton()).toBeNull();
    flushDeals();
    const suggestion = http.expectOne(extractions);
    expect(suggestion.request.body).toEqual({
      transcript: originalText,
      availableDeals: [{ id: '101', name: 'Acme' }],
    });
    suggestion.flush(extractionResponse());
    harness.detectChanges();
    expect(applyButton()).not.toBeNull();
  });

  it('discards an old A response after A → B → A and refreshes the deal without another save', async () => {
    await reopenWithRealInsights();
    vi.useFakeTimers();
    try {
      flushDeals(suggestionDeals);
      http.expectOne(savedInsights).flush(extractionResponse());
      const reopeningSuggestion = http.expectOne(extractions);
      editText('A');
      expect(reopeningSuggestion.cancelled).toBe(true);
      vi.advanceTimersByTime(1000);
      const old = http.expectOne(extractions);
      expect(old.request.body).toMatchObject({ transcript: 'A', transcriptId: 'job-77' });

      editText('B');
      editText('A');
      old.flush(extractionResponse(acme));
      harness.detectChanges();
      expect(applyButton()).toBeNull();
      vi.advanceTimersByTime(1000);
      const current = http.expectOne(extractions);
      expect(current.request.body).toMatchObject({ transcript: 'A' });
      expect(current.request.body).not.toHaveProperty('transcriptId');
      current.flush(extractionResponse({ dealId: '303', dealName: 'Another deal' }));
      harness.detectChanges();
      expect(element().querySelector('.suggested-deal')?.textContent).toContain('Another deal');
      expect(applyButton()).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('cancels the old suggestion and ignores a pending edit when the transcript changes', async () => {
    await reopenWithRealInsights();
    vi.useFakeTimers();
    try {
      flushDeals(suggestionDeals);
      http.expectOne(savedInsights).flush(extractionResponse());
      const stale = http.expectOne(extractions);
      editText('Old pending edit');
      expect(stale.cancelled).toBe(true);
      session.setTranscript({ id: 'job-new', text: 'New transcript' });
      harness.detectChanges();
      http.expectOne('/api/transcriptions/job-new').flush(extractionResponse());
      const current = http.expectOne(extractions);
      expect(current.request.body).toMatchObject({ transcript: 'New transcript' });
      vi.advanceTimersByTime(1000);
      http.expectNone(extractions);
      http.expectNone(dealsEndpoint);
      current.flush(extractionResponse({ dealId: '303', dealName: 'Another deal' }));
      harness.detectChanges();
      expect(element().querySelector('.suggested-deal')?.textContent).toContain('Another deal');
      expect(dealInput().value).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('should display a labelled Deal Code field and both requested actions', () => {
    expect(element().querySelector('label[for="review-deal-code"]')?.textContent).toBe('Deal Code');
    expect(dealInput().getAttribute('aria-describedby')).toContain('deal-code-help');
    expect(approveButton().textContent?.trim()).toBe('Approve and send to HubSpot');
    expect(discardButton()).toBeDefined();
    http.expectNone(() => true);
  });

  it('should display deal names and IDs and fall back to the ID when a name is missing', () => {
    expect(element().querySelector('label[for="review-deal-select"]')?.textContent).toBe(
      'Deal HubSpot',
    );
    expect(dealSelect().disabled).toBe(false);
    expect(dealSelect().value).toBe('');
    const options = Array.from(dealSelect().options).slice(1);
    expect(options.map((option) => [option.value, option.textContent?.trim()])).toEqual([
      ['101', 'Acme (101)'],
      ['202', '202'],
    ]);
  });

  it('should keep manual entry available while deals are loading and when the list is empty', async () => {
    await reopenReview();

    expect(dealListStatus()).toContain('Caricamento dei deal');
    expect(dealSelect().disabled).toBe(true);
    expect(dealInput().disabled).toBe(false);
    setDealCode('Deal manuale');

    flushDeals([]);

    expect(dealListStatus()).toContain('Nessun deal disponibile');
    expect(dealSelect().disabled).toBe(true);
    expect(dealInput().value).toBe('Deal manuale');
    expect(approveButton().disabled).toBe(false);
  });

  it('should allow manual approval after a 500 response from GET deals', async () => {
    await reopenReview();
    http
      .expectOne({ method: 'GET', url: dealsEndpoint })
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    harness.detectChanges();

    expect(dealListStatus()).toContain('Impossibile caricare i deal');
    expect(dealSelect().disabled).toBe(true);
    expect(dealInput().disabled).toBe(false);
    setDealCode('Deal manuale');
    submit();

    const request = http.expectOne({ method: 'POST', url: endpoint });
    expect(request.request.body.dealCode).toBe('Deal manuale');
    request.flush({ status: 'success', dealId: '303', noteId: 'note-1', noteIds: ['note-1'] });
    harness.detectChanges();
    expect(element().querySelector('.success')?.textContent).toContain('note-1');
  });

  it('should replace manual input with the selected ID and send the revised text', () => {
    const text = '  Testo rivisto.\nSeconda riga.  ';
    setDealCode('Deal precedente');
    editText(text);
    selectDeal('101');

    expect(dealInput().value).toBe('101');
    expect(dealSelect().value).toBe('101');
    http.expectNone(endpoint);
    submit();

    const request = http.expectOne({ method: 'POST', url: endpoint });
    expect(request.request.body).toEqual({ dealCode: '101', text, transcriptId: 'job-77' });
    request.flush({ status: 'success', dealId: '101', noteId: 'note-1', noteIds: ['note-1'] });
    harness.detectChanges();
    expect(element().querySelector('.success')?.textContent).toContain('note-1');
    expect(session.transcript()?.text).toBe(text);
    expect(dealSelect().disabled).toBe(true);
    expect(approveButton().disabled).toBe(true);
  });

  it.each(['Altro deal', '202', '101'])(
    'should clear the menu and submit manual input %s after choosing a deal',
    (code) => {
      selectDeal('101');
      setDealCode(code);

      expect(dealInput().value).toBe(code);
      expect(dealSelect().value).toBe('');
      submit();

      const request = http.expectOne({ method: 'POST', url: endpoint });
      expect(request.request.body.dealCode).toBe(code);
      request.flush({ status: 'success' });
    },
  );

  it('should reset both deal controls and validation when the job ID changes', () => {
    selectDeal('101');
    editText('');
    submit();
    expect(element().querySelector('#transcript-validation-error')).not.toBeNull();

    session.setTranscript({ id: 'next-job', text: 'Testo di un altro documento.' });
    harness.detectChanges();

    expect(textarea().value).toBe('Testo di un altro documento.');
    expect(dealInput().value).toBe('');
    expect(dealSelect().value).toBe('');
    expect(element().querySelector('[role="alert"]')).toBeNull();
    expect(approveButton().disabled).toBe(false);
    http.expectNone(() => true);
  });

  it('should accept a new source after an external local discard without reusing the old decision', () => {
    expect(session.discard('job-77')).toBe(true);
    session.setTranscript({ id: 'next-job', text: 'Nuovo documento dopo Discard.' });
    harness.detectChanges();

    expect(textarea().value).toBe('Nuovo documento dopo Discard.');
    expect(dealInput().value).toBe('');
    expect(approveButton().disabled).toBe(false);
    http.expectNone(() => true);
  });

  it.each(['', '   '])(
    'should block empty or whitespace Deal Code with its own message: %j',
    (dealCode) => {
      setDealCode(dealCode);
      submit();
      expect(element().querySelector('#deal-code-error')?.textContent).toContain(
        'Inserisci il Deal Code',
      );
      expect(dealInput().getAttribute('aria-invalid')).toBe('true');
      expect(element().querySelector('#transcript-validation-error')).toBeNull();
      http.expectNone(() => true);
    },
  );

  it.each(['', ' \n\t '])(
    'should block empty or whitespace transcript with its own message: %j',
    (text) => {
      setDealCode('DEAL-5');
      editText(text);
      submit();
      expect(element().querySelector('#transcript-validation-error')?.textContent).toContain(
        'La trascrizione è vuota',
      );
      expect(element().querySelector('#deal-code-error')).toBeNull();
      http.expectNone(() => true);
    },
  );

  it('should send exactly the edited transcript and entered Deal Code as JSON', () => {
    const text = '  Testo corretto dall’utente.\nNuova riga.  ';
    setDealCode(' DEAL-5 ');
    editText(text);
    submit();
    const request = http.expectOne(endpoint);
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({ dealCode: ' DEAL-5 ', text, transcriptId: 'job-77' });
    request.flush({ status: 'success', dealId: 'deal-123', noteId: 'note-456' });
    harness.detectChanges();
    expect(element().querySelector('.success')?.textContent).toContain('note-456');
    expect(approveButton().disabled).toBe(true);
    expect(discardButton().disabled).toBe(false);
    expect(textarea().readOnly).toBe(true);
  });

  it('should allow clearing the local session after success without undoing the remote note', () => {
    setDealCode('DEAL-5');
    submit();
    http.expectOne(endpoint).flush({ status: 'success', noteId: 'note-456' });
    harness.detectChanges();
    expect(approveButton().disabled).toBe(true);
    expect(discardButton().disabled).toBe(false);

    discardButton().click();
    harness.detectChanges();
    expect(session.transcript()).toBeNull();
    expect(session.decisionFor('job-77')).toEqual({ kind: 'discarded' });
    expect(element().querySelector('textarea')).toBeNull();
    http.expectNone(() => true);
  });

  it('should block duplicate submits, editing and discard while approval is pending', () => {
    setDealCode('DEAL-5');
    submit();
    const request = http.expectOne(endpoint);
    expect(element().textContent).toContain('Approvazione in corso');
    expect(approveButton().disabled).toBe(true);
    expect(discardButton().disabled).toBe(true);
    expect(dealInput().disabled).toBe(true);
    expect(dealSelect().disabled).toBe(true);
    expect(textarea().readOnly).toBe(true);
    submit();
    discardButton().click();
    http.expectNone(endpoint);
    expect(session.transcript()?.id).toBe('job-77');
    request.flush({ status: 'success', noteId: 'note-456' });
  });

  it('should preserve the success lock when leaving and reopening the same document', async () => {
    setDealCode('DEAL-5');
    editText('Correzione effettivamente approvata.');
    submit();
    http.expectOne(endpoint).flush({ status: 'success', noteId: 'note-456' });
    await reopenReview();
    flushDeals();
    expect(element().querySelector('.success')?.textContent).toContain('note-456');
    expect(textarea().value).toBe('Correzione effettivamente approvata.');
    expect(approveButton().disabled).toBe(true);
    submit();
    http.expectNone(() => true);
  });

  it('should show success without a note reference and prevent reapproval', () => {
    setDealCode('DEAL-5');
    submit();
    http.expectOne(endpoint).flush({ status: 'success' });
    harness.detectChanges();
    expect(element().querySelector('.success')?.textContent).toContain('inviata con successo');
    expect(element().querySelector('.success')?.textContent).toContain(
      'non ha restituito il riferimento',
    );
    expect(approveButton().disabled).toBe(true);
    submit();
    http.expectNone(() => true);
  });

  it('should display HTTP 400 details while preserving corrections and Deal Code', () => {
    setDealCode('DEAL-5');
    editText('Correzione da conservare.');
    submit();
    http
      .expectOne(endpoint)
      .flush(
        { error: 'No deal found with code: DEAL-5' },
        { status: 400, statusText: 'Bad Request' },
      );
    harness.detectChanges();
    expect(element().querySelector('[role="alert"]')?.textContent).toContain('No deal found');
    expect(textarea().value).toBe('Correzione da conservare.');
    expect(dealInput().value).toBe('DEAL-5');
    expect(textarea().readOnly).toBe(false);
    expect(approveButton().disabled).toBe(false);
    http.expectNone(() => true);
  });

  it('should explain network failure and allow a deliberate retry with the retained draft', () => {
    setDealCode('DEAL-5');
    editText('Bozza conservata dopo errore.');
    submit();
    http.expectOne(endpoint).error(new ProgressEvent('error'));
    harness.detectChanges();
    expect(element().querySelector('[role="alert"]')?.textContent).toContain('Errore di rete');
    expect(dealInput().value).toBe('DEAL-5');
    expect(textarea().value).toBe('Bozza conservata dopo errore.');
    http.expectNone(() => true);

    submit();
    const retry = http.expectOne(endpoint);
    expect(retry.request.body).toEqual({
      dealCode: 'DEAL-5',
      text: 'Bozza conservata dopo errore.',
      transcriptId: 'job-77',
    });
    retry.flush({ status: 'success', noteId: 'note-retry' });
    harness.detectChanges();
    expect(element().querySelector('.success')?.textContent).toContain('note-retry');
  });

  it('should explain an incomplete response without losing user data', () => {
    setDealCode('DEAL-5');
    editText('Bozza corretta.');
    submit();
    http.expectOne(endpoint).flush({});
    harness.detectChanges();
    expect(element().querySelector('[role="alert"]')?.textContent).toContain('risposta incompleta');
    expect(element().querySelector('[role="alert"]')?.textContent).toContain(
      'controlla che la nota',
    );
    expect(textarea().value).toBe('Bozza corretta.');
    expect(dealInput().value).toBe('DEAL-5');
    expect(approveButton().disabled).toBe(false);
  });

  it('should explain a server error and retain the form for correction', () => {
    setDealCode('DEAL-5');
    submit();
    http
      .expectOne(endpoint)
      .flush({ error: 'Service unavailable.' }, { status: 500, statusText: 'Server Error' });
    harness.detectChanges();
    expect(element().querySelector('[role="alert"]')?.textContent).toContain(
      'Service unavailable.',
    );
    expect(dealInput().value).toBe('DEAL-5');
    expect(approveButton().disabled).toBe(false);
    http.expectNone(() => true);
  });

  it('should discard the session and draft without HTTP and allow returning to Upload', async () => {
    setDealCode('DEAL-5');
    editText('Bozza da scartare.');
    const page: TranscriptReviewPage = harness.routeDebugElement!.query(
      By.directive(TranscriptReviewPage),
    ).componentInstance;
    discardButton().click();
    harness.detectChanges();

    expect(session.transcript()).toBeNull();
    expect(page.draftText()).toBeNull();
    expect(element().querySelector('textarea')).toBeNull();
    expect(element().querySelector('#review-deal-code')).toBeNull();
    expect(element().textContent).toContain('Trascrizione scartata');
    http.expectNone(() => true);

    element().querySelector<HTMLAnchorElement>('a[href="/audio-upload"]')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(TestBed.inject(Router).url).toBe('/audio-upload');
    http.expectNone(() => true);
  });

  it('should block a discarded document and allow a new session to start cleanly', async () => {
    discardButton().click();
    harness.detectChanges();
    const error = vi.fn();
    TestBed.inject(TranscriptApprovalApi)
      .approve('job-77', { dealCode: 'DEAL-5', text: 'Testo precedente.' })
      .subscribe({ error });
    expect(error).toHaveBeenCalledTimes(1);
    session.setTranscript({ id: 'job-77', text: 'Da non ripristinare.' });
    expect(session.transcript()).toBeNull();
    http.expectNone(() => true);

    await harness.navigateByUrl('/audio-upload');
    session.setTranscript({ id: 'new-job', text: 'Nuova trascrizione.' });
    await harness.navigateByUrl('/transcript-review');
    flushDeals();
    expect(textarea().value).toBe('Nuova trascrizione.');
    expect(dealInput().value).toBe('');
    expect(approveButton().disabled).toBe(false);
  });

  it('should never offer or send approval from the demo even with a real session present', async () => {
    await harness.navigateByUrl('/transcript-review/demo');
    expect(element().textContent).toContain('Modalità dimostrativa locale');
    expect(element().querySelector('app-transcript-review-actions')).toBeNull();
    expect(element().querySelector('#review-deal-code')).toBeNull();
    expect(element().textContent).not.toContain('Approve and send to HubSpot');
    editText('Modifica dimostrativa.');
    const demoButtons = Array.from(element().querySelectorAll('button'));
    demoButtons.find((button) => button.textContent?.includes('Simula aggiornamento'))!.click();
    demoButtons.find((button) => button.textContent?.includes('Simula errore'))!.click();
    harness.detectChanges();
    expect(textarea().value).toBe('Modifica dimostrativa.');
    expect(session.transcript()?.id).toBe('job-77');
    const error = vi.fn();
    TestBed.inject(TranscriptApprovalApi)
      .approve('demo-transcript-scrum-53', { dealCode: 'DEAL-5', text: 'Demo.' })
      .subscribe({ error });
    expect(error).toHaveBeenCalledTimes(1);
    http.expectNone(() => true);
  });

  it('should not cancel or duplicate an approval when navigating away during the request', async () => {
    setDealCode('DEAL-5');
    editText('Correzione inviata prima del cambio pagina.');
    submit();
    const request = http.expectOne(endpoint);
    await TestBed.inject(Router).navigateByUrl('/audio-upload');
    harness.detectChanges();
    expect(request.cancelled).toBe(false);

    await TestBed.inject(Router).navigateByUrl('/transcript-review');
    harness.detectChanges();
    flushDeals();
    expect(approveButton().disabled).toBe(true);
    submit();
    http.expectNone(endpoint);

    request.flush({ status: 'success', noteId: 'note-after-navigation' });
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(element().querySelector('.success')?.textContent).toContain('note-after-navigation');
    expect(textarea().value).toBe('Correzione inviata prima del cambio pagina.');
    expect(approveButton().disabled).toBe(true);
  });
});
