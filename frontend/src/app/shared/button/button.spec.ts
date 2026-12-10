import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Button } from './button';

describe('Button', () => {
  let fixture: ComponentFixture<Button>;
  let button: HTMLButtonElement;

  const setInput = (name: string, value: unknown) => {
    fixture.componentRef.setInput(name, value);
    fixture.detectChanges();
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Button],
    }).compileComponents();

    fixture = TestBed.createComponent(Button);

    // the required inputs must be set before the first detectChanges call
    fixture.componentRef.setInput('backgroundColor', '#000000');
    fixture.componentRef.setInput('textColor', '#ffffff');
    fixture.detectChanges();

    button = fixture.nativeElement.querySelector('button');
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('should render the text', () => {
    setInput('text', 'Salva');

    expect(button.textContent).toContain('Salva');
  });

  it('should apply the size class', () => {
    expect(button.classList).toContain('button-medium');

    setInput('size', 'large');

    expect(button.classList).toContain('button-large');
    expect(button.classList).not.toContain('button-medium');
  });

  it('should set the CSS custom properties from the color inputs', () => {
    expect(button.style.getPropertyValue('--button-background')).toBe('#000000');
    expect(button.style.getPropertyValue('--button-color')).toBe('#ffffff');
  });

  it('should use text as aria-label fallback', () => {
    setInput('text', 'Salva');
    expect(button.getAttribute('aria-label')).toBe('Salva');

    setInput('ariaLabel', 'Salva documento');
    expect(button.getAttribute('aria-label')).toBe('Salva documento');
  });

  it('should emit onClick when clicked', () => {
    const events: MouseEvent[] = [];
    fixture.componentInstance.onClick.subscribe((e) => events.push(e));

    button.click();

    expect(events.length).toBe(1);
  });

  it('should not emit onClick when disabled', () => {
    const events: MouseEvent[] = [];
    fixture.componentInstance.onClick.subscribe((e) => events.push(e));
    setInput('disabled', true);

    button.click();

    expect(button.disabled).toBe(true);
    expect(events.length).toBe(0);
  });
});
