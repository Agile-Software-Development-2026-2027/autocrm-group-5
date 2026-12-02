import { ComponentFixture, TestBed } from '@angular/core/testing';
import { InsightsPreview } from './insights-preview';

describe('InsightsPreview', () => {
  let component: InsightsPreview;
  let fixture: ComponentFixture<InsightsPreview>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InsightsPreview],
    }).compileComponents();

    fixture = TestBed.createComponent(InsightsPreview);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
