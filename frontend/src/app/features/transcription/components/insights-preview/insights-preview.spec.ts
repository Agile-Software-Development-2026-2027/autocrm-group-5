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

  it('should create', () => {
    expect(component).toBeTruthy();
    expect(component.insights()).toEqual([]);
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

  it('allows editing and deleting insights and emits insightsChange', () => {
    const emitted: Insight[][] = [];
    component.insightsChange.subscribe((items) => emitted.push(items));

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
    const emitted: Insight[][] = [];
    component.insightsChange.subscribe((items) => emitted.push(items));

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
