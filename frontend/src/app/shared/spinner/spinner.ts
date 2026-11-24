import { Component, input, InputSignal } from '@angular/core';

@Component({
  selector: 'app-spinner',
  templateUrl: './spinner.html',
  styleUrl: './spinner.css',
})
export class Spinner {
  text: InputSignal<string> = input('');
  fontSize: InputSignal<string> = input('');
  role: InputSignal<string> = input('');
  color: InputSignal<string | null> = input<string | null>(null);
  backgroundColor: InputSignal<string | null> = input<string | null>(null);
  addPanel: InputSignal<boolean> = input(false);
}
