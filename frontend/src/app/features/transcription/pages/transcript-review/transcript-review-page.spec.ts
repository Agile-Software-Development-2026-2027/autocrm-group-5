import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { TranscriptSource } from '../../models/transcript-source';
import { TranscriptReviewPage } from './transcript-review-page';
import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { API_BASE_URL } from '../../../../core/config/api-base-url';
import { of, Subject } from 'rxjs';
import { Insight } from '../../models/insight';
import { InsightsApi } from '../../data-access/insight-api';
import { InsightsPreview } from '../../components/insights-preview/insights-preview';
import { Mocked } from 'vitest';

describe('TranscriptReviewPage', () => {
  let fixture: ComponentFixture<TranscriptReviewPage>;
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TranscriptReviewPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: API_BASE_URL, useValue: '/api' },
        { provide: InsightsApi, useValue: { processInsights: vi.fn().mockReturnValue(of([])) } },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(TranscriptReviewPage);
    fixture.detectChanges();
    element = fixture.nativeElement;
  });

  function setTranscript(transcript: TranscriptSource | null): void {
    fixture.componentRef.setInput('transcript', transcript);
    fixture.detectChanges();
  }

  function textarea(): HTMLTextAreaElement {
    return element.querySelector<HTMLTextAreaElement>('textarea')!;
  }

  function edit(text: string): void {
    textarea().value = text;
    textarea().dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  it('should render the normal review page without backend or demo data', () => {
    expect(element.querySelector('h1')?.textContent).toBe('Transcript Review');
    expect(element.querySelector('h2')?.textContent).toBe('Nessuna trascrizione disponibile');
    expect(element.querySelector('app-transcript-editor')).not.toBeNull();
    expect(element.querySelector('textarea')).toBeNull();
    expect(fixture.componentInstance.draftText()).toBeNull();
  });

  it('should render the supplied transcript and retain its identity', () => {
    setTranscript({ id: 'job-53', text: 'Trascrizione ricevuta.' });

    expect(textarea().value).toBe('Trascrizione ricevuta.');
    expect(fixture.componentInstance.draftText()).toBe('Trascrizione ricevuta.');
    expect(fixture.componentInstance.transcriptId()).toBe('job-53');
    expect(fixture.componentInstance.isDirty()).toBe(false);
  });

  it('should retain editor corrections in the page for future review actions', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });
    edit('Testo corretto.\nNuova riga.');
    fixture.detectChanges();

    expect(fixture.componentInstance.draftText()).toBe('Testo corretto.\nNuova riga.');
    expect(fixture.componentInstance.isDirty()).toBe(true);
    expect(textarea().value).toBe('Testo corretto.\nNuova riga.');
    expect(element.querySelector('[role="status"]')?.textContent).toContain(
      'modifiche sono conservate',
    );
  });

  it('should preserve edits when the parent resends the same transcript as a new object', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });
    edit('Correzioni locali.');

    setTranscript({ id: 'job-53', text: 'Testo originale.' });

    expect(textarea().value).toBe('Correzioni locali.');
    expect(fixture.componentInstance.draftText()).toBe('Correzioni locali.');
    expect(fixture.componentInstance.isDirty()).toBe(true);
  });

  it('should preserve edits when an updated source arrives for the same transcript', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });
    edit('Correzioni locali.');

    setTranscript({ id: 'job-53', text: 'Nuovo testo dalla sorgente.' });

    expect(textarea().value).toBe('Correzioni locali.');
    expect(fixture.componentInstance.isDirty()).toBe(true);
  });

  it('should apply updated source text when the draft has not been modified', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });

    setTranscript({ id: 'job-53', text: 'Aggiornamento della sorgente.' });

    expect(textarea().value).toBe('Aggiornamento della sorgente.');
    expect(fixture.componentInstance.draftText()).toBe('Aggiornamento della sorgente.');
    expect(fixture.componentInstance.isDirty()).toBe(false);
  });

  it('should start a fresh draft only when a different transcript is explicitly supplied', () => {
    setTranscript({ id: 'job-53', text: 'Prima trascrizione.' });
    edit('Correzioni alla prima trascrizione.');

    setTranscript({ id: 'job-66', text: 'Seconda trascrizione.' });

    expect(textarea().value).toBe('Seconda trascrizione.');
    expect(fixture.componentInstance.transcriptId()).toBe('job-66');
    expect(fixture.componentInstance.isDirty()).toBe(false);
  });

  it('should keep a modified draft if the parent temporarily supplies no source', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });
    edit('Bozza da conservare.');

    setTranscript(null);

    expect(fixture.componentInstance.draftText()).toBe('Bozza da conservare.');
    expect(fixture.componentInstance.transcriptId()).toBe('job-53');
    expect(textarea().value).toBe('Bozza da conservare.');
  });

  it('should show the empty state for an absent source when the draft is unmodified', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });

    setTranscript(null);

    expect(fixture.componentInstance.draftText()).toBeNull();
    expect(element.querySelector('textarea')).toBeNull();
    expect(element.querySelector('h2')?.textContent).toBe('Nessuna trascrizione disponibile');
  });

  it('should display the load failure passed by the parent without fake text', () => {
    fixture.componentRef.setInput('loadError', 'Caricamento della trascrizione fallito.');
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Caricamento della trascrizione fallito.',
    );
    expect(element.querySelector('textarea')).toBeNull();
    expect(fixture.componentInstance.draftText()).toBeNull();
  });

  it('should preserve the corrected draft across load errors and recovery', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });
    edit('Bozza modificata.');
    fixture.componentRef.setInput('loadError', 'Errore temporaneo.');
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Errore temporaneo.');
    expect(fixture.componentInstance.draftText()).toBe('Bozza modificata.');
    expect(textarea().value).toBe('Bozza modificata.');

    fixture.componentRef.setInput('loadError', null);
    fixture.detectChanges();

    expect(element.querySelector('[role="alert"]')).toBeNull();
    expect(textarea().value).toBe('Bozza modificata.');
    expect(fixture.componentInstance.draftText()).toBe('Bozza modificata.');
  });

  it('should retain an intentionally cleared transcript despite subsequent source updates', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });
    edit('');

    setTranscript({ id: 'job-53', text: 'Aggiornamento da non sovrascrivere.' });

    expect(textarea().value).toBe('');
    expect(fixture.componentInstance.draftText()).toBe('');
    expect(fixture.componentInstance.isDirty()).toBe(true);
  });

  it('should allow editing a loaded transcript that is initially empty', () => {
    setTranscript({ id: 'job-53', text: '' });
    expect(textarea().value).toBe('');
    expect(fixture.componentInstance.isDirty()).toBe(false);

    edit('Testo inserito.');

    expect(fixture.componentInstance.draftText()).toBe('Testo inserito.');
    expect(fixture.componentInstance.isDirty()).toBe(true);
  });

  it('should accept source updates again after the user restores the original text', () => {
    setTranscript({ id: 'job-53', text: 'Testo originale.' });
    edit('Correzioni locali.');
    edit('Testo originale.');
    expect(fixture.componentInstance.isDirty()).toBe(false);

    setTranscript({ id: 'job-53', text: 'Nuovo testo dalla sorgente.' });

    expect(textarea().value).toBe('Nuovo testo dalla sorgente.');
    expect(fixture.componentInstance.isDirty()).toBe(false);
  });

  describe('Insights section', () => {
    let insightsApiResponses: Subject<Insight[]>[];
    let insightsApi: Mocked<InsightsApi>;

    const actionPoint = (): Insight => ({
      id: 'id-action-point',
      type: 'ACTION_POINT',
      text: 'this is an action point',
    });
    const task = (): Insight => ({ id: 'id-task', type: 'TASK', text: 'this is a task' });

    beforeEach(() => {
      vi.useFakeTimers();
      insightsApiResponses = [];
      insightsApi = TestBed.inject(InsightsApi) as Mocked<InsightsApi>;

      insightsApi.processInsights.mockImplementation(() => {
        const response = new Subject<Insight[]>();
        insightsApiResponses.push(response);
        return response;
      });
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    function insightsPreview(): InsightsPreview {
      return fixture.debugElement.query(By.directive(InsightsPreview)).componentInstance;
    }

    function respond(index: number, insights: Insight[]): void {
      insightsApiResponses[index].next(insights);
      insightsApiResponses[index].complete();
      fixture.detectChanges();
    }

    function fail(index: number): void {
      insightsApiResponses[index].error(new HttpErrorResponse({ status: 500 }));
      fixture.detectChanges();
    }

    function editAndWaitDebounce(text: string): void {
      edit(text);
      vi.advanceTimersByTime(500);
      fixture.detectChanges();
    }

    describe('when the transcript arrives', () => {
      it('if the transcript is empty, the call to the backend to extract the insights is not made', () => {
        setTranscript({ id: 'job-53', text: '' });

        expect(insightsApi.processInsights).not.toHaveBeenCalled();
      });

      it('does not call the backend when the transcript is whitespace only', () => {
        setTranscript({ id: 'job-53', text: '   \n  ' });

        expect(insightsApi.processInsights).not.toHaveBeenCalled();
      });

      it('does not call the backend when there is no transcript', () => {
        setTranscript(null);

        expect(insightsApi.processInsights).not.toHaveBeenCalled();
      });

      it('requests the insights with the transcript id and text', () => {
        setTranscript({ id: 'job-53', text: 'Trascrizione ricevuta.' });

        expect(insightsApi.processInsights).toHaveBeenCalledTimes(1);
        expect(insightsApi.processInsights).toHaveBeenCalledWith(
          'job-53',
          'Trascrizione ricevuta.',
        );
      });

      it('shows the loading state while the request is pending', () => {
        setTranscript({ id: 'job-53', text: 'Trascrizione ricevuta.' });

        expect(insightsPreview().isLoading()).toBe(true);
        expect(insightsPreview().insights()).toEqual([]);
        expect(insightsPreview().error()).toBeNull();
      });

      it('passes the returned insights to the preview', () => {
        setTranscript({ id: 'job-53', text: 'Trascrizione ricevuta.' });

        respond(0, [actionPoint(), task()]);

        expect(insightsPreview().isLoading()).toBe(false);
        expect(insightsPreview().insights()).toEqual([actionPoint(), task()]);
        expect(insightsPreview().error()).toBeNull();
      });

      it('shows no insights when the backend returns an empty list', () => {
        setTranscript({ id: 'job-53', text: 'Trascrizione ricevuta.' });

        respond(0, []);

        expect(insightsPreview().isLoading()).toBe(false);
        expect(insightsPreview().insights()).toEqual([]);
        expect(insightsPreview().error()).toBeNull();
      });

      it('shows an error when the backend call fails', () => {
        setTranscript({ id: 'job-53', text: 'Trascrizione ricevuta.' });

        fail(0);

        expect(insightsPreview().isLoading()).toBe(false);
        expect(insightsPreview().insights()).toEqual([]);
        expect(insightsPreview().error()).toEqual(expect.any(String));
      });

      it('does not touch the draft when the insights call fails', () => {
        setTranscript({ id: 'job-53', text: 'Testo originale.' });

        fail(0);

        expect(textarea().value).toBe('Testo originale.');
        expect(fixture.componentInstance.draftText()).toBe('Testo originale.');
      });

      it('recovers from an error when a new transcript is supplied', () => {
        setTranscript({ id: 'job-53', text: 'Prima trascrizione.' });
        fail(0);

        setTranscript({ id: 'job-66', text: 'Seconda trascrizione.' });
        respond(1, [task()]);

        expect(insightsPreview().error()).toBeNull();
        expect(insightsPreview().insights()).toEqual([task()]);
      });
    });

    describe('when the user edits the text', () => {
      beforeEach(() => {
        setTranscript({ id: 'job-53', text: 'Testo originale.' });
        respond(0, [actionPoint()]);
        insightsApi.processInsights.mockClear();
      });

      it('does not call the backend before the debounce has elapsed', () => {
        edit('Testo corretto.');
        vi.advanceTimersByTime(499);

        expect(insightsApi.processInsights).not.toHaveBeenCalled();
      });

      it('requests new insights after the debounce with the corrected text', () => {
        editAndWaitDebounce('Testo corretto.');

        expect(insightsApi.processInsights).toHaveBeenCalledTimes(1);
        expect(insightsApi.processInsights).toHaveBeenCalledWith('job-53', 'Testo corretto.');
      });

      it('sends only the last text when the user types several times within the debounce window', () => {
        edit('T');
        vi.advanceTimersByTime(200);
        edit('Te');
        vi.advanceTimersByTime(200);
        edit('Testo finale.');
        vi.advanceTimersByTime(500);

        expect(insightsApi.processInsights).toHaveBeenCalledTimes(1);
        expect(insightsApi.processInsights).toHaveBeenCalledWith('job-53', 'Testo finale.');
      });

      it('sends the trimmed text', () => {
        editAndWaitDebounce('  Testo con spazi.  \n');

        expect(insightsApi.processInsights).toHaveBeenCalledWith('job-53', 'Testo con spazi.');
      });

      it('does not repeat the request when only whitespace changes', () => {
        editAndWaitDebounce('Testo corretto.');
        editAndWaitDebounce('Testo corretto.   ');

        expect(insightsApi.processInsights).toHaveBeenCalledTimes(1);
      });

      it('shows the loading state while the new request is pending, hiding the old insights', () => {
        editAndWaitDebounce('Testo corretto.');

        expect(insightsPreview().isLoading()).toBe(true);
        expect(insightsPreview().insights()).toEqual([]);
      });

      it('replaces the old insights with the new ones', () => {
        editAndWaitDebounce('Testo corretto.');

        respond(1, [task()]);

        expect(insightsPreview().insights()).toEqual([task()]);
      });

      it('does not call the backend and clears the insights when the text is emptied', () => {
        editAndWaitDebounce('');

        expect(insightsApi.processInsights).not.toHaveBeenCalled();
        expect(insightsPreview().insights()).toEqual([]);
        expect(insightsPreview().isLoading()).toBe(false);
      });

      it('ignores a stale response when a newer request has been made', () => {
        // indici: 0 = caricamento iniziale, 1 = seconda versione, 2 = terza versione
        editAndWaitDebounce('Seconda versione.');
        editAndWaitDebounce('Terza versione.');

        respond(2, [task()]);
        respond(1, [actionPoint()]); // arriva in ritardo, la sottoscrizione è già chiusa

        expect(insightsPreview().insights()).toEqual([task()]);
      });
    });

    describe('request lifecycle', () => {
      it('cancels the pending request when a newer one starts', () => {
        setTranscript({ id: 'job-53', text: 'Testo originale.' });
        expect(insightsApiResponses[0].observed).toBe(true);

        editAndWaitDebounce('Testo corretto.');

        expect(insightsApiResponses[0].observed).toBe(false);
        expect(insightsApiResponses[1].observed).toBe(true);
      });

      it('unsubscribes from the pending request when the page is destroyed', () => {
        setTranscript({ id: 'job-53', text: 'Trascrizione ricevuta.' });
        expect(insightsApiResponses[0].observed).toBe(true);

        fixture.destroy();

        expect(insightsApiResponses[0].observed).toBe(false);
      });

      it('does not request insights after the page is destroyed', () => {
        setTranscript({ id: 'job-53', text: 'Testo originale.' });
        edit('Testo corretto.');
        insightsApi.processInsights.mockClear();

        fixture.destroy();
        vi.advanceTimersByTime(500);

        expect(insightsApi.processInsights).not.toHaveBeenCalled();
      });
    });
  });
});
