import { Component, input, InputSignal } from '@angular/core';
import { LucideCircleCheck, LucideListTodo, LucideDot, LucideSparkles, LucideOctagonX } from '@lucide/angular';

import { Insight } from '../../models/insight';
import { Spinner } from '../../../../shared/spinner/spinner';

@Component({
  imports: [LucideCircleCheck, LucideListTodo, LucideDot, LucideSparkles, LucideOctagonX, Spinner],
  selector: 'app-insights-preview',
  styleUrl: './insights-preview.css',
  templateUrl: './insights-preview.html',
})
export class InsightsPreview {
  isLoading: InputSignal<boolean> = input<boolean>(false);
  error: InputSignal<string | null> = input<string | null>(null);

  insights: Insight[] = [
    { id: '0', type: 'TASK', text: 'Complete project documentation' },
    { id: '1', type: 'TASK', text: 'Review pending requirements' },
    { id: '2', type: 'TASK', text: 'Update user interface' },
    { id: '3', type: 'TASK', text: 'Fix reported bugs' },
    { id: '4', type: 'TASK', text: 'Write unit tests' },
    { id: '5', type: 'TASK', text: 'Implement authentication' },
    { id: '6', type: 'TASK', text: 'Optimize application performance' },
    { id: '7', type: 'TASK', text: 'Refactor existing components' },
    { id: '8', type: 'TASK', text: 'Review pull requests' },
    { id: '9', type: 'TASK', text: 'Prepare project release' },

    { id: '10', type: 'ACTION_POINT', text: 'Schedule a team meeting' },
    { id: '11', type: 'ACTION_POINT', text: 'Contact the project manager' },
    { id: '12', type: 'ACTION_POINT', text: 'Share project updates' },
    { id: '13', type: 'ACTION_POINT', text: 'Assign tasks to team members' },
    { id: '14', type: 'ACTION_POINT', text: 'Define project priorities' },
    { id: '15', type: 'ACTION_POINT', text: 'Set deadlines for pending tasks' },
    { id: '16', type: 'ACTION_POINT', text: 'Collect stakeholder feedback' },
    { id: '17', type: 'ACTION_POINT', text: 'Document meeting decisions' },
    { id: '18', type: 'ACTION_POINT', text: 'Follow up on open issues' },
    { id: '19', type: 'ACTION_POINT', text: 'Send final project report' },
  ];

  get actionPoints() {
    return this.insights.filter((insight: Insight) => insight.type === 'ACTION_POINT');
  }

  get tasks() {
    return this.insights.filter((insight: Insight) => insight.type === 'TASK');
  }
}
