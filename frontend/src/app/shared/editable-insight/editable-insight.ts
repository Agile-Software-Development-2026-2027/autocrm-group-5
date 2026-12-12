import {
  Component,
  computed,
  effect,
  ElementRef,
  input,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { Button } from '../button/button';

import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideEdit2, lucideTrash2, lucideCheck, lucideX, lucideCalendar } from '@ng-icons/lucide';

@Component({
  selector: 'app-editable-insight',
  standalone: true,
  imports: [Button, NgIcon],
  providers: [
    provideIcons({
      lucideEdit2,
      lucideTrash2,
      lucideCheck,
      lucideX,
      lucideCalendar,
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
  /** Shows the due date line (tasks only); dueDate is YYYY-MM-DD or null. */
  showDueDate = input(false);
  dueDate = input<string | null | undefined>(null);

  /** 2026-12-09 -> 09/12/2026, without Date() so no timezone can shift the day. */
  readonly dueDateLabel = computed(() => {
    const value = this.dueDate()?.trim();
    if (!value) return 'Nessuna scadenza';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    return `Scadenza: ${match ? `${match[3]}/${match[2]}/${match[1]}` : value}`;
  });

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
