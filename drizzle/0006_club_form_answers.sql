CREATE TABLE `club_form_answers` (
	`form_id` text NOT NULL,
	`member_id` text NOT NULL,
	`answers` text NOT NULL,
	PRIMARY KEY(`form_id`, `member_id`)
);
--> statement-breakpoint
CREATE INDEX `club_form_answers_member` ON `club_form_answers` (`member_id`);