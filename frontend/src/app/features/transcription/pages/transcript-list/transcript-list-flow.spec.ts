import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { createAppRoutes } from '../../../../app.routes';
import { API_BASE_URL } from '../../../../core/config/api-base-url';
import { TranscriptionSession } from '../../data-access/transcription-session';
import { TranscriptListItem } from '../../models/transcription-job';
import { InsightsApi } from '../../data-access/insight-api';
import { of } from 'rxjs';

describe('Stored transcript list and editor with mocked HTTP', () => {
  const endpoint = '/api/transcriptions';
  const dealsEndpoint = '/api/hubspot/deals';
  const syncEndpoint = '/api/hubspot/sync';
  const deals = [{ dealId: '101', dealName: 'Acme', dealStage: null }];
  const manual = {
    jobId: 'upload-1',
    title: 'registrazione.wav',
    source: 'MANUAL',
    status: 'done',
    transcript: 'Prima trascrizione.',
  } satisfies TranscriptListItem;
  const fireflies = {
    jobId: 'meeting-2',
    title: 'Riunione di progetto',
    source: 'FIREFLIES',
    status: 'done',
    transcript: 'Testo Fireflies.\nSeconda riga.',
  } satisfies TranscriptListItem;
  let harness: RouterTestingHarness;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(createAppRoutes(false)),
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
  });

  afterEach(() => http.verify());

  function page(): HTMLElement {
    return harness.routeNativeElement!;
  }

  function listRequest() {
    return http.expectOne({ method: 'GET', url: endpoint });
  }

  function loadRows(rows: TranscriptListItem[], dealsAvailable = true): void {
    listRequest().flush(rows);
    harness.detectChanges();
    if (rows.some((row) => row.status === 'done' && row.transcript?.trim())) {
      const request = http.expectOne({ method: 'GET', url: dealsEndpoint });
      if (dealsAvailable) {
        request.flush(deals);
      } else {
        request.flush(null, { status: 500, statusText: 'Internal Server Error' });
      }
      harness.detectChanges();
    }
  }

  function checkRow(index: number): void {
    page().querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')[index].click();
    harness.detectChanges();
  }

  function dealCode(): HTMLInputElement {
    return page().querySelector<HTMLInputElement>('#list-deal-code')!;
  }

  function setDealCode(value: string): void {
    dealCode().value = value;
    dealCode().dispatchEvent(new Event('input', { bubbles: true }));
    harness.detectChanges();
  }

  function dealSelect(): HTMLSelectElement {
    return page().querySelector<HTMLSelectElement>('#list-deal-select')!;
  }

  function selectDeal(): void {
    dealSelect().value = '101';
    dealSelect().dispatchEvent(new Event('change', { bubbles: true }));
    harness.detectChanges();
  }

  function sendButton(): HTMLButtonElement {
    return page().querySelector<HTMLButtonElement>('.list-sync button[type="submit"]')!;
  }

  function submitSync(): void {
    page()
      .querySelector('.list-sync')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    harness.detectChanges();
  }

  function syncRequest() {
    return http.expectOne({ method: 'POST', url: syncEndpoint });
  }

  it('should show loading and render titles, sources and status in the order received', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    expect(page().querySelector('[role="status"]')?.textContent).toContain('Caricamento');

    loadRows([manual, fireflies]);

    const rows = Array.from(page().querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain(manual.title);
    expect(rows[0].textContent).toContain('Upload manuale');
    expect(rows[0].textContent).toContain('Completata');
    expect(rows[1].textContent).toContain(fireflies.title);
    expect(rows[1].textContent).toContain('Fireflies');
    expect(rows[1].textContent).toContain('Completata');
  });

  it('should delete a transcript via its Delete button and refresh the list', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([manual, fireflies]);

    const deleteButtons = page().querySelectorAll<HTMLButtonElement>('tbody button');
    expect(deleteButtons).toHaveLength(2);
    deleteButtons[0].click();

    http.expectOne({ method: 'DELETE', url: `${endpoint}/${manual.jobId}` }).flush(null);
    harness.detectChanges();

    // deleting triggers a fresh GET of the list; the deal selector stays mounted
    // (fireflies is still selectable), so no new deals fetch happens here.
    listRequest().flush([fireflies]);
    harness.detectChanges();

    const rows = Array.from(page().querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(1);
    expect(rows[0].textContent).toContain(fireflies.title);
  });

  it('should offer to upload audio when no transcripts are stored', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([]);

    expect(page().querySelector('[role="status"]')?.textContent).toContain(
      'Nessuna trascrizione salvata',
    );
    expect(page().querySelector('table')).toBeNull();
    const uploadLink = page().querySelector<HTMLAnchorElement>('a[href="/audio-upload"]')!;
    expect(uploadLink.textContent?.trim()).toBe('Carica un audio');
    uploadLink.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/audio-upload');
  });

  it('should display a backend error and reload the list on retry', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    listRequest().flush(null, { status: 500, statusText: 'Internal Server Error' });
    harness.detectChanges();

    expect(page().querySelector('[role="alert"]')?.textContent).toContain(
      'Impossibile caricare le trascrizioni',
    );
    const retry = page().querySelector('button')!;
    expect(retry.textContent?.trim()).toBe('Riprova');
    retry.click();
    harness.detectChanges();
    expect(page().querySelector('[role="status"]')?.textContent).toContain('Caricamento');

    loadRows([manual]);
    expect(page().querySelector('[role="alert"]')).toBeNull();
    expect(page().querySelector('.transcript-title')?.textContent).toBe(manual.title);
  });

  it('should explain why processing, failed and textless rows cannot be opened', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([
      { ...manual, jobId: 'pending', title: 'In attesa', status: 'processing', transcript: null },
      {
        ...manual,
        jobId: 'failed',
        title: 'Terminata con errore',
        status: 'failed',
        transcript: null,
      },
      { ...manual, jobId: 'no-text', title: 'Senza testo', transcript: null },
      { ...manual, jobId: 'blank-text', title: 'Testo vuoto', transcript: ' \n ' },
    ]);

    const rows = Array.from(page().querySelectorAll('tbody tr'));
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.querySelector('input')?.disabled)).toBe(true);
    expect(rows.map((row) => row.querySelector('a'))).toEqual([null, null, null, null]);
    expect(rows.map((row) => row.querySelector('.reason')?.textContent?.trim())).toEqual([
      'Il testo sarà disponibile al termine dell’elaborazione.',
      'La trascrizione non è riuscita.',
      'Testo non disponibile.',
      'Testo non disponibile.',
    ]);
  });

  it('should send only the selected transcript, using the ID picked from the menu', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([manual, fireflies]);
    checkRow(1);
    expect(TestBed.inject(Router).url).toBe('/transcriptions');
    expect(dealSelect().selectedOptions[0].value).toBe('');
    selectDeal();
    expect(dealCode().value).toBe('101');
    expect(dealSelect().selectedOptions[0].textContent?.trim()).toBe('Acme (101)');
    sendButton().click();

    const request = syncRequest();
    expect(request.request.body).toEqual({
      dealCode: '101',
      transcripts: [{ text: fireflies.transcript, transcriptId: fireflies.jobId }],
    });
    request.flush({ status: 'success', dealId: '101', noteId: 'note-1', noteIds: ['note-1'] });
    harness.detectChanges();
    expect(page().querySelector('.sync-success')?.textContent).toContain('note-1');
    expect(page().querySelectorAll('input:checked')).toHaveLength(0);
    http.expectNone(syncEndpoint);
  });

  it('should send both usable rows in one POST and ignore a second submit while pending', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([
      manual,
      fireflies,
      { ...manual, jobId: 'pending', status: 'processing', transcript: null },
    ]);
    checkRow(1);
    checkRow(0);
    checkRow(2);
    selectDeal();
    setDealCode('Deal manuale');
    expect(dealSelect().value).toBe('');
    sendButton().click();
    harness.detectChanges();

    const request = syncRequest();
    expect(request.request.body).toEqual({
      dealCode: 'Deal manuale',
      transcripts: [
        { text: manual.transcript, transcriptId: manual.jobId },
        { text: fireflies.transcript, transcriptId: fireflies.jobId },
      ],
    });
    expect(sendButton().disabled).toBe(true);
    expect(dealCode().disabled).toBe(true);
    sendButton().click();
    submitSync();
    http.expectNone(syncEndpoint);

    request.flush({
      status: 'success',
      dealId: '101',
      noteId: 'note-1',
      noteIds: ['note-1', 'note-2'],
    });
    harness.detectChanges();
    expect(page().querySelector('.sync-success')?.textContent).toContain('Note create: 2');
  });

  it('should block a POST without a selected transcript or a nonblank deal', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([manual]);
    setDealCode('101');
    expect(sendButton().disabled).toBe(true);
    submitSync();
    checkRow(0);
    setDealCode('  ');
    expect(sendButton().disabled).toBe(true);
    submitSync();
    http.expectNone(syncEndpoint);
  });

  it.each([
    ['No deal found with code: Test', 'Deal non trovato'],
    ['Multiple deals found with code: Test. No note was created.', 'Più deal hanno questo nome'],
    ['HubSpot returned an unknown error.', 'Verifica quali note sono state create'],
  ])('should retain the selection and deal code after %s', async (backendError, message) => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([manual, fireflies]);
    checkRow(0);
    checkRow(1);
    setDealCode('Test');
    sendButton().click();
    syncRequest().flush({ error: backendError }, { status: 400, statusText: 'Bad Request' });
    harness.detectChanges();

    expect(page().querySelector('.list-sync [role="alert"]')?.textContent).toContain(message);
    expect(dealCode().value).toBe('Test');
    expect(page().querySelectorAll('tbody input:checked')).toHaveLength(2);
    expect(sendButton().disabled).toBe(false);
    http.expectNone(syncEndpoint);
  });

  it('should allow a manual deal when the GET of deals fails', async () => {
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([manual], false);
    expect(dealSelect().disabled).toBe(true);
    expect(dealCode().disabled).toBe(false);
    checkRow(0);
    setDealCode('101');
    sendButton().click();

    const request = syncRequest();
    expect(request.request.body.dealCode).toBe('101');
    request.flush({ status: 'success', dealId: '101', noteId: 'note-1', noteIds: ['note-1'] });
  });

  it('should open the clicked Fireflies transcript while preserving the upload session', async () => {
    const session = TestBed.inject(TranscriptionSession);
    const upload = { id: manual.jobId, text: 'Bozza proveniente dalla sessione di upload.' };
    session.setTranscript(upload);
    harness = await RouterTestingHarness.create('/transcriptions');
    loadRows([manual, fireflies]);

    page().querySelectorAll<HTMLAnchorElement>('tbody a')[1].click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/transcriptions/meeting-2');
    http.expectOne({ method: 'GET', url: `${endpoint}/meeting-2` }).flush({
      jobId: fireflies.jobId,
      status: fireflies.status,
      transcript: fireflies.transcript,
    });
    harness.detectChanges();

    expect(page().querySelector('textarea')?.value).toBe(fireflies.transcript);
    expect(page().querySelector('app-transcript-review-actions')).toBeNull();
    expect(page().querySelector('.suggested-deal')).toBeNull();
    expect(session.transcript()).toEqual(upload);
  }, 15_000);

  it('should open a detail URL directly without a list or upload session', async () => {
    harness = await RouterTestingHarness.create('/transcriptions/meeting-2');
    expect(page().querySelector('[role="status"]')?.textContent).toContain('Caricamento');
    http.expectOne({ method: 'GET', url: `${endpoint}/meeting-2` }).flush({
      jobId: fireflies.jobId,
      status: fireflies.status,
      transcript: fireflies.transcript,
    });
    harness.detectChanges();

    expect(page().querySelector('textarea')?.value).toBe(fireflies.transcript);
    http.expectNone(endpoint);
  });

  it('should offer a way back to the list if a transcript is no longer available', async () => {
    harness = await RouterTestingHarness.create('/transcriptions/missing');
    http
      .expectOne({ method: 'GET', url: `${endpoint}/missing` })
      .flush({ error: 'Job ID not found.' }, { status: 404, statusText: 'Not Found' });
    harness.detectChanges();

    expect(page().querySelector('[role="alert"]')?.textContent).toContain('non è più disponibile');
    expect(page().querySelector('textarea')).toBeNull();
    page().querySelector<HTMLAnchorElement>('a[href="/transcriptions"]')!.click();
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(TestBed.inject(Router).url).toBe('/transcriptions');
    loadRows([]);
  });
});
