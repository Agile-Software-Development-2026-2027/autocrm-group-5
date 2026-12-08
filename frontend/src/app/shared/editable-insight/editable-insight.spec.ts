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
});
