import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Spinner } from './spinner';

describe('Spinner', () => {
  let component: Spinner;
  let fixture: ComponentFixture<Spinner>;
  let element: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Spinner],
    }).compileComponents();

    fixture = TestBed.createComponent(Spinner);
    component = fixture.componentInstance;
    element = fixture.nativeElement.querySelector('.loading-indicator');

    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should display the provided text', () => {
    fixture.componentRef.setInput('text', 'spinner text');

    fixture.detectChanges();
    const message = element.querySelector('.loading-message');

    expect(message?.textContent?.trim()).toBe('spinner text');
  });

  it('should display the spinner', () => {
    const spinner = element.querySelector('.loading-spinner');

    expect(spinner).not.toBeNull();
  });

  it('should not display the panel by default', () => {
    expect(element.classList.contains('loading-panel')).toBe(false);
  });

  it('should display the panel when addPanel is true', () => {
    fixture.componentRef.setInput('addPanel', true);

    fixture.detectChanges();

    expect(element.classList.contains('loading-panel')).toBe(true);
  });

  it('should apply the custom colors', () => {
    fixture.componentRef.setInput('color', '#ffffff');
    fixture.componentRef.setInput('backgroundColor', '#000000');

    fixture.detectChanges();

    expect(element.style.getPropertyValue('--loading-accent-color')).toBe('#ffffff');
    expect(element.style.getPropertyValue('--loading-background-color')).toBe('#000000');
  });

  it('should apply a custom role', () => {
    fixture.componentRef.setInput('role', 'alert');

    fixture.detectChanges();

    expect(element.getAttribute('role')).toBe('alert');
  });
});
