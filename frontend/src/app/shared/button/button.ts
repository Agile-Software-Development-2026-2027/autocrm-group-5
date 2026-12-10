import { Component, input, output, InputSignal, OutputEmitterRef } from '@angular/core';
import { NgIcon } from '@ng-icons/core';

export type ButtonSize = 'small' | 'medium' | 'large';
export type ButtonType = 'button' | 'submit' | 'reset';
export type IconPosition = 'before' | 'after';

@Component({
  selector: 'app-button',
  standalone: true,
  imports: [NgIcon],
  styleUrl: './button.css',
  templateUrl: './button.html',
})
export class Button {
  text: InputSignal<string> = input('');

  icon: InputSignal<string> = input('');
  iconPosition: InputSignal<IconPosition> = input<IconPosition>('before');
  iconSize: InputSignal<string> = input('1.1em');

  backgroundColor: InputSignal<string> = input.required<string>();
  textColor: InputSignal<string> = input.required<string>();
  hoverBackgroundColor: InputSignal<string> = input('');
  borderColor: InputSignal<string> = input('');
  focusColor: InputSignal<string> = input('');

  size: InputSignal<ButtonSize> = input<ButtonSize>('medium');

  type: InputSignal<ButtonType> = input<ButtonType>('button');
  disabled: InputSignal<boolean> = input(false);
  ariaLabel: InputSignal<string> = input('');

  onClick: OutputEmitterRef<MouseEvent> = output<MouseEvent>();
}
