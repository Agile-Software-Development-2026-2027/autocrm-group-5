import { ComponentFixture, TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { EditableInsight } from './editable-insight';

describe('EditableRow', () => {
  let component: EditableInsight;
  let fixture: ComponentFixture<EditableInsight>;
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EditableInsight],
    }).compileComponents();

    fixture = TestBed.createComponent(EditableInsight);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('text', 'Elemento iniziale');
    fixture.detectChanges();
    element = fixture.nativeElement;
    await fixture.whenStable();
  });

  function button(label: string): HTMLButtonElement {
    return element.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
  }

  it('should create and display the provided text', () => {
    expect(component).toBeTruthy();
    expect(element.textContent).toContain('Elemento iniziale');
  });

  it('allows editing and saving a new value', () => {
    const emitted: string[] = [];
    component.textChange.subscribe((value) => emitted.push(value));

    button('Modifica').click();
    fixture.detectChanges();

    const input = element.querySelector<HTMLTextAreaElement>('textarea.editable-insight-input')!;
    expect(input.value).toBe('Elemento iniziale');

    input.value = '  Testo aggiornato  ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    button('Salva').click();
    fixture.detectChanges();

    expect(emitted).toEqual(['Testo aggiornato']);
    expect(component.isEditing()).toBe(false);
  });

  it('cancels editing without emitting changes', () => {
    const emitted: string[] = [];
    component.textChange.subscribe((value) => emitted.push(value));

    button('Modifica').click();
    fixture.detectChanges();

    const input = element.querySelector<HTMLTextAreaElement>('textarea.editable-insight-input')!;
    input.value = 'Modifica annullata';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    button('Annulla').click();
    fixture.detectChanges();

    expect(emitted).toEqual([]);
    expect(component.isEditing()).toBe(false);
  });

  it('emits deleteRequested when clicking delete', () => {
    const onDelete = vi.fn();
    component.deleteRequested.subscribe(onDelete);

    button('Elimina').click();

    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  function dueDateText(): string | undefined {
    return element.querySelector('.editable-insight-due')?.textContent?.trim();
  }

  it('does not show a due date unless asked', () => {
    fixture.componentRef.setInput('dueDate', '2026-12-09');
    fixture.detectChanges();

    expect(dueDateText()).toBeUndefined();
  });

  it('shows the due date as dd/mm/yyyy', () => {
    fixture.componentRef.setInput('showDueDate', true);
    fixture.componentRef.setInput('dueDate', '2026-12-09');
    fixture.detectChanges();

    expect(dueDateText()).toBe('Scadenza: 09/12/2026');
  });

  it('says there is no due date when it is missing', () => {
    fixture.componentRef.setInput('showDueDate', true);
    fixture.componentRef.setInput('dueDate', null);
    fixture.detectChanges();

    expect(dueDateText()).toBe('Nessuna scadenza');
    expect(element.querySelector('.editable-insight-due')!.classList).toContain('is-missing');
  });
});
