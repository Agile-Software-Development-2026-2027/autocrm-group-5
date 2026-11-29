import { Component, input, InputSignal } from '@angular/core';
import {
  LucideCircleCheck,
  LucideListTodo,
  LucideDot,
  LucideSparkles,
  LucideOctagonX,
} from '@lucide/angular';

import { Insight } from '../../models/insight';
import { Spinner } from '../../../../shared/spinner/spinner';

@Component({
  imports: [LucideCircleCheck, LucideListTodo, LucideDot, LucideSparkles, LucideOctagonX, Spinner],
  selector: 'app-insights-preview',
  styleUrl: './insights-preview.css',
  templateUrl: './insights-preview.html',
})
export class InsightsPreview {
  readonly isLoading: InputSignal<boolean> = input<boolean>(false);
  readonly error: InputSignal<string | null> = input<string | null>(null);
  readonly insights: InputSignal<Insight[]> = input<Insight[]>([]);

  get actionPoints() {
    return this.insights().filter((insight: Insight) => insight.type === 'ACTION_POINT');
  }

  get tasks() {
    return this.insights().filter((insight: Insight) => insight.type === 'TASK');
  }
}
