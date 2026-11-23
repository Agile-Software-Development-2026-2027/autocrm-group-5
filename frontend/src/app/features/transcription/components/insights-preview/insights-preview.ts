import { Component, input, InputSignal } from '@angular/core';
import { Insight } from '../../models/insight';

@Component({
  imports: [],
  selector: 'app-insights-preview',
  styleUrl: './insights-preview.css',
  templateUrl: './insights-preview.html',
})
export class InsightsPreview {
  isLoading: InputSignal<boolean> = input<boolean>(false);
  error: InputSignal<string | null> = input<string | null>(null);

  insights: Insight[] = [
    {
      id: '0',
      type: 'TASK',
      text: 'task 1',
    },
    {
      id: '1',
      type: 'TASK',
      text: 'task 2',
    },
    {
      id: '2',
      type: 'ACTION_POINT',
      text: 'action point',
    },
    {
      id: '3',
      type: 'TASK',
      text: 'task 3',
    },
  ];

  get actionPoints() {
    return this.insights.filter((insight: Insight) => insight.type === 'ACTION_POINT');
  }

  get tasks() {
    return this.insights.filter((insight: Insight) => insight.type === 'TASK');
  }
}
