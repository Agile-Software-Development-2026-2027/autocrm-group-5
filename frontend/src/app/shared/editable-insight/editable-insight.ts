import {
  Component,
  effect,
  ElementRef,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { Button } from '../button/button';

import { provideIcons } from '@ng-icons/core';
import { lucideEdit2, lucideTrash2, lucideCheck, lucideX } from '@ng-icons/lucide';

@Component({
  selector: 'app-editable-insight',
  standalone: true,
  imports: [Button],
  providers: [
    provideIcons({
      lucideEdit2,
      lucideTrash2,
      lucideCheck,
      lucideX,
    }),
  ],
  styleUrl: './editable-insight.css',
  templateUrl: './editable-insight.html',
})
export class EditableInsight implements OnInit {
  text = input.required<string>();
  placeholder = input('');
  textChange = output<string>();
  initialEditing = input(false);

  deleteRequested = output<void>();
  cancelRequested = output<void>();

  isEditing = signal(false);
  editedText = signal('');

  private readonly editField = viewChild<ElementRef<HTMLTextAreaElement>>('editField');

  constructor() {
    effect(() => {
      const field = this.editField()?.nativeElement;
      if (field && this.isEditing()) {
        field.focus();
        field.setSelectionRange(field.value.length, field.value.length);
      }
    });
  }

  ngOnInit(): void {
    if (this.initialEditing()) {
      this.startEditing();
    }
  }

  startEditing(): void {
    this.editedText.set(this.text());
    this.isEditing.set(true);
  }

  updateText(event: Event): void {
    const target = event.target as HTMLTextAreaElement;
    this.editedText.set(target.value);
  }

  onEnterKey(event: Event): void {
    event.preventDefault();
    this.onSave();
  }

  onSave(): void {
    const value = this.editedText().trim();

    if (!value) return;

    this.textChange.emit(value);
    this.isEditing.set(false);
  }

  onCancel(): void {
    this.editedText.set(this.text());
    this.isEditing.set(false);
    this.cancelRequested.emit();
  }

  onDelete(): void {
    this.deleteRequested.emit();
  }
}
