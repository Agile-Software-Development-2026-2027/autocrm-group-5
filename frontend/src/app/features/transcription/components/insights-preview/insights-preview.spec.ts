import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InsightsPreview } from './insights-preview';
import { Insight } from '../../models/insight';

describe('InsightsPreview', () => {
  let component: InsightsPreview;
  let fixture: ComponentFixture<InsightsPreview>;
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InsightsPreview],
    }).compileComponents();

    fixture = TestBed.createComponent(InsightsPreview);
    component = fixture.componentInstance;
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  function counts(): (string | undefined)[] {
    return Array.from(element.querySelectorAll('.group-count')).map((el) => el.textContent?.trim());
  }

  function collectEmissions(): Insight[][] {
    const emitted: Insight[][] = [];
    component.insightsChange.subscribe((items) => emitted.push(items));
    return emitted;
  }

  function setInputs(inputs: Record<string, unknown>): void {
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
  }

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(component.insights()).toEqual([]);
  });

  it('shows the deal at the bottom and emits its id only when applying is enabled', () => {
    const applied = vi.fn();
    component.applyDeal.subscribe(applied);
    expect(element.querySelector('.suggested-deal')).toBeNull();
    setInputs({ suggestedDeal: { dealId: '101', dealName: 'Acme' } });
    const card = element.querySelector<HTMLElement>('.suggested-deal')!;
    expect(card.parentElement?.lastElementChild).toBe(card);
    expect(card.textContent).toContain('Deal suggerito');
    expect(card.textContent).toContain('Acme');
    const button = card.querySelector('button')!;
    expect(button.textContent?.trim()).toBe('Applica');
    expect(applied).not.toHaveBeenCalled();
    setInputs({ dealApplicationDisabled: true });
    expect(button.disabled).toBe(true);
    button.click();
    expect(applied).not.toHaveBeenCalled();
    setInputs({ dealApplicationDisabled: false });
    button.click();
    expect(applied).toHaveBeenCalledExactlyOnceWith('101');
  });

  it('renders real action points and tasks in separate lists with counts', () => {
    const insights: Insight[] = [
      { id: 'ap-0', type: 'ACTION_POINT', text: 'Confermare sconto 10%' },
      { id: 'ap-1', type: 'ACTION_POINT', text: 'Aggiornare proposta commerciale' },
      { id: 'task-0', type: 'TASK', text: 'Inviare contratto firmato' },
    ];

    fixture.componentRef.setInput('insights', insights);
    fixture.detectChanges();

    expect(counts()).toEqual(['2', '1']);
    expect(element.querySelectorAll('.action-points .insight-item')).toHaveLength(2);
    expect(element.querySelectorAll('.task .insight-item')).toHaveLength(1);
    expect(element.textContent).toContain('Confermare sconto 10%');
    expect(element.textContent).toContain('Aggiornare proposta commerciale');
    expect(element.textContent).toContain('Inviare contratto firmato');
  });

  it('shows the due date of each task and none for action points', () => {
    setInputs({
      insights: [
        { id: 'ap-0', type: 'ACTION_POINT', text: 'Confermare sconto 10%' },
        { id: 'task-0', type: 'TASK', text: 'Inviare preventivo', dueDate: '2026-12-09' },
        { id: 'task-1', type: 'TASK', text: 'Scrivere guida utenti', dueDate: null },
      ] satisfies Insight[],
    });

    const taskDates = Array.from(element.querySelectorAll('.task .editable-insight-due')).map((el) =>
      el.textContent?.trim(),
    );
    expect(taskDates).toEqual(['Scadenza: 09/12/2026', 'Nessuna scadenza']);
    expect(element.querySelectorAll('.action-points .editable-insight-due')).toHaveLength(0);
  });

  it('allows editing and deleting insights and emits insightsChange', () => {
    const emitted = collectEmissions();

    const insights: Insight[] = [
      { id: 'ap-0', type: 'ACTION_POINT', text: 'Action point iniziale' },
      { id: 'task-0', type: 'TASK', text: 'Task iniziale' },
    ];
    fixture.componentRef.setInput('insights', insights);
    fixture.detectChanges();

    const firstEditButton = element.querySelector<HTMLButtonElement>(
      '.action-points button[aria-label="Modifica"]',
    )!;
    firstEditButton.click();
    fixture.detectChanges();

    const input = element.querySelector<HTMLTextAreaElement>('textarea')!;
    input.value = 'Action point modificato';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('button[aria-label="Salva"]')!.click();
    fixture.detectChanges();

    expect(element.textContent).toContain('Action point modificato');
    expect(emitted.at(-1)).toEqual([
      { id: 'ap-0', type: 'ACTION_POINT', text: 'Action point modificato' },
      { id: 'task-0', type: 'TASK', text: 'Task iniziale' },
    ]);

    element.querySelector<HTMLButtonElement>('.task button[aria-label="Elimina"]')!.click();
    fixture.detectChanges();

    expect(counts()).toEqual(['1', '0']);
    expect(element.textContent).toContain('Nessun task individuato.');
    expect(emitted.at(-1)).toEqual([
      { id: 'ap-0', type: 'ACTION_POINT', text: 'Action point modificato' },
    ]);
  });

  it('allows adding a new action point and a new task from the group headers', () => {
    const emitted = collectEmissions();

    fixture.componentRef.setInput('insights', [
      { id: 'ap-0', type: 'ACTION_POINT', text: 'Action point esistente' },
    ]);
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('button[aria-label="Aggiungi action point"]')!.click();
    fixture.detectChanges();

    const apInput = element.querySelector<HTMLTextAreaElement>('.action-points textarea')!;
    apInput.value = 'Nuovo action point aggiunto';
    apInput.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('.action-points button[aria-label="Salva"]')!.click();
    fixture.detectChanges();

    expect(counts()).toEqual(['2', '0']);
    expect(element.textContent).toContain('Nuovo action point aggiunto');
    expect(emitted.at(-1)?.[0]).toMatchObject({
      type: 'ACTION_POINT',
      text: 'Nuovo action point aggiunto',
    });

    element.querySelector<HTMLButtonElement>('button[aria-label="Aggiungi task"]')!.click();
    fixture.detectChanges();

    const taskInput = element.querySelector<HTMLTextAreaElement>('.task textarea')!;
    taskInput.value = 'Nuovo task aggiunto';
    taskInput.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    element.querySelector<HTMLButtonElement>('.task button[aria-label="Salva"]')!.click();
    fixture.detectChanges();

    expect(counts()).toEqual(['2', '1']);
    expect(element.textContent).toContain('Nuovo task aggiunto');

    element.querySelector<HTMLButtonElement>('button[aria-label="Aggiungi task"]')!.click();
    fixture.detectChanges();
    element.querySelector<HTMLButtonElement>('.task button[aria-label="Annulla"]')!.click();
    fixture.detectChanges();

    expect(element.querySelector('.task textarea')).toBeNull();
    expect(counts()).toEqual(['2', '1']);
  });

  it.each([
    {
      label: 'action point',
      type: 'ACTION_POINT',
      group: '.action-points',
      addLabel: 'Aggiungi action point',
      expectedCounts: ['1', '0'],
    },
    {
      label: 'task',
      type: 'TASK',
      group: '.task',
      addLabel: 'Aggiungi task',
      expectedCounts: ['0', '1'],
    },
  ])(
    'adds a $label when the insights list is empty and emits it',
    ({ type, group, addLabel, expectedCounts }) => {
      const emitted = collectEmissions();

      fixture.componentRef.setInput('insights', []);
      fixture.detectChanges();
      expect(counts()).toEqual(['0', '0']);

      element.querySelector<HTMLButtonElement>(`button[aria-label="${addLabel}"]`)!.click();
      fixture.detectChanges();

      const input = element.querySelector<HTMLTextAreaElement>(`${group} textarea`)!;
      input.value = 'Primo elemento';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      fixture.detectChanges();

      element.querySelector<HTMLButtonElement>(`${group} button[aria-label="Salva"]`)!.click();
      fixture.detectChanges();

      expect(counts()).toEqual(expectedCounts);
      expect(element.querySelectorAll(`${group} .insight-item`)).toHaveLength(1);
      expect(element.textContent).toContain('Primo elemento');
      expect(emitted).toHaveLength(1);
      expect(emitted[0]).toEqual([{ id: expect.any(String), type, text: 'Primo elemento' }]);
    },
  );

  describe('when there is an error or loading is in progress', () => {
    const blockingStates = [
      { label: 'error', inputs: { error: 'Servizio momentaneamente non disponibile.' } },
      { label: 'loading', inputs: { isLoading: true } },
    ];

    it.each(blockingStates)('does not emit when creating an insight ($label)', ({ inputs }) => {
      const emitted = collectEmissions();
      setInputs({ insights: [] });
      setInputs(inputs);

      component['onCreateInsight']('ACTION_POINT', 'Inserimento bloccato');

      expect(emitted).toEqual([]);
    });

    it.each(blockingStates)('does not emit when editing an insight ($label)', ({ inputs }) => {
      const emitted = collectEmissions();
      setInputs({ insights: [{ id: 'ap-0', type: 'ACTION_POINT', text: 'Originale' }] });
      setInputs(inputs);

      component['onEditInsight']('ap-0', 'Modifica bloccata');

      expect(emitted).toEqual([]);
    });

    it.each(blockingStates)('does not emit when deleting an insight ($label)', ({ inputs }) => {
      const emitted = collectEmissions();
      setInputs({ insights: [{ id: 'ap-0', type: 'ACTION_POINT', text: 'Da eliminare' }] });
      setInputs(inputs);

      component['onDeleteInsight']('ap-0');

      expect(emitted).toEqual([]);
    });

    it('emits again once the error is cleared and loading is finished', () => {
      const emitted = collectEmissions();
      setInputs({ insights: [], error: 'Errore', isLoading: true });

      component['onCreateInsight']('ACTION_POINT', 'Bloccato');
      expect(emitted).toEqual([]);

      setInputs({ error: null, isLoading: false });

      component['onCreateInsight']('ACTION_POINT', 'Consentito');
      expect(emitted).toHaveLength(1);
      expect(emitted[0][0]).toMatchObject({ type: 'ACTION_POINT', text: 'Consentito' });
    });
  });

  it('renders loading and error states', () => {
    fixture.componentRef.setInput('isLoading', true);
    fixture.detectChanges();
    expect(element.textContent).toContain('Aggiornamento degli insights...');

    fixture.componentRef.setInput('isLoading', false);
    fixture.componentRef.setInput('error', 'Servizio momentaneamente non disponibile.');
    fixture.detectChanges();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'Servizio momentaneamente non disponibile.',
    );
    expect(counts()).toEqual(['0', '0']);
  });

  it('disables add buttons when canAddInsights is false', () => {
    fixture.componentRef.setInput('canAddInsights', false);
    fixture.detectChanges();

    const buttons = element.querySelectorAll<HTMLButtonElement>(
      'button[aria-label="Aggiungi action point"], button[aria-label="Aggiungi task"]',
    );
    expect(buttons).toHaveLength(2);
    buttons.forEach((b) => expect(b.disabled).toBe(true));
  });
});
