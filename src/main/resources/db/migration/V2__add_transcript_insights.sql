--Transcript insights, action points and tasks saved per transcript.
CREATE TABLE transcript_insights (
                                     transcript_id VARCHAR(255) NOT NULL,
                                     language      VARCHAR(10),
                                     model         VARCHAR(100),
                                     updated_at    TIMESTAMP WITH TIME ZONE NOT NULL,
                                     CONSTRAINT pk_transcript_insights PRIMARY KEY (transcript_id),
                                     CONSTRAINT fk_transcript_insights_transcript FOREIGN KEY (transcript_id) REFERENCES transcripts (id)
);

CREATE TABLE transcript_action_points (
                                          transcript_id VARCHAR(255) NOT NULL,
                                          position      INT NOT NULL,
                                          title         VARCHAR(255) NOT NULL,
                                          description   VARCHAR(2000),
                                          CONSTRAINT pk_transcript_action_points PRIMARY KEY (transcript_id, position),
                                          CONSTRAINT fk_action_points_insights FOREIGN KEY (transcript_id) REFERENCES transcript_insights (transcript_id)
);

CREATE TABLE transcript_tasks (
                                  transcript_id VARCHAR(255) NOT NULL,
                                  position      INT NOT NULL,
                                  title         VARCHAR(255) NOT NULL,
                                  description   VARCHAR(2000),
                                  assignee      VARCHAR(255),
                                  due_date      VARCHAR(10),
                                  priority      VARCHAR(10),
                                  CONSTRAINT pk_transcript_tasks PRIMARY KEY (transcript_id, position),
                                  CONSTRAINT fk_tasks_insights FOREIGN KEY (transcript_id) REFERENCES transcript_insights (transcript_id)
);
