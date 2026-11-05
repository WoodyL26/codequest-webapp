SET NAMES utf8mb4;
SET time_zone = '+00:00';

DROP TABLE IF EXISTS answers;
DROP TABLE IF EXISTS session_players;
DROP TABLE IF EXISTS game_sessions;
DROP TABLE IF EXISTS questions;
DROP TABLE IF EXISTS question_sets;
DROP TABLE IF EXISTS board_spaces;
DROP TABLE IF EXISTS account_tokens;
DROP TABLE IF EXISTS users;
DROP TABLE IF EXISTS sessions;

CREATE TABLE users (
  user_id        INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name           VARCHAR(100) NOT NULL,
  email          VARCHAR(255) NOT NULL,
  password_hash  CHAR(60)     NULL DEFAULT NULL,
  role           ENUM('student','teacher','admin')      NOT NULL DEFAULT 'student',
  status         ENUM('pending','active','deactivated','deleted') NOT NULL DEFAULT 'active',
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id),
  UNIQUE KEY uk_users_email (email),
  CONSTRAINT chk_users_name CHECK (CHAR_LENGTH(name) BETWEEN 2 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE account_tokens (
  token_id    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  token_hash  CHAR(64)     NOT NULL,
  purpose     ENUM('invite','reset') NOT NULL,
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL DEFAULT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (token_id),
  UNIQUE KEY uk_tokens_hash (token_hash),
  KEY idx_tokens_user (user_id),
  CONSTRAINT fk_tokens_user FOREIGN KEY (user_id)
    REFERENCES users (user_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE board_spaces (
  space_no    TINYINT UNSIGNED NOT NULL,
  space_type  ENUM('normal','boost','bug') NOT NULL DEFAULT 'normal',
  PRIMARY KEY (space_no),
  CONSTRAINT chk_space_no CHECK (space_no BETWEEN 1 AND 30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE question_sets (
  set_id       INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name         VARCHAR(40) NOT NULL,
  level        ENUM('easy','medium','hard') NOT NULL DEFAULT 'medium',
  teacher_id   INT UNSIGNED NULL DEFAULT NULL,
  is_archived  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (set_id),
  KEY idx_sets_teacher (teacher_id),
  CONSTRAINT fk_sets_teacher FOREIGN KEY (teacher_id)
    REFERENCES users (user_id) ON DELETE RESTRICT,
  CONSTRAINT chk_sets_name CHECK (CHAR_LENGTH(name) BETWEEN 1 AND 40)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE questions (
  question_id     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  set_id          INT UNSIGNED NOT NULL,
  card_no         TINYINT UNSIGNED NOT NULL,
  question_text   VARCHAR(500) NOT NULL,
  code_snippet    TEXT NULL,
  option_a        VARCHAR(200) NOT NULL,
  option_b        VARCHAR(200) NOT NULL,
  option_c        VARCHAR(200) NOT NULL,
  option_d        VARCHAR(200) NOT NULL,
  correct_option  ENUM('A','B','C','D') NOT NULL,
  explanation     VARCHAR(500) NOT NULL,
  is_archived     BOOLEAN NOT NULL DEFAULT FALSE,
  active_card_no  TINYINT UNSIGNED
                  GENERATED ALWAYS AS (IF(is_archived = 0, card_no, NULL)) STORED,
  created_by      INT UNSIGNED NOT NULL,
  created_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (question_id),
  UNIQUE KEY uk_questions_set_card (set_id, active_card_no),
  KEY idx_questions_card (card_no),
  KEY idx_questions_creator (created_by),
  CONSTRAINT fk_questions_set FOREIGN KEY (set_id)
    REFERENCES question_sets (set_id) ON DELETE RESTRICT,
  CONSTRAINT fk_questions_card FOREIGN KEY (card_no)
    REFERENCES board_spaces (space_no) ON DELETE RESTRICT,
  CONSTRAINT fk_questions_creator FOREIGN KEY (created_by)
    REFERENCES users (user_id) ON DELETE RESTRICT,
  CONSTRAINT chk_questions_snippet CHECK (code_snippet IS NULL OR CHAR_LENGTH(code_snippet) <= 2000)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE game_sessions (
  session_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  join_code   CHAR(6) NOT NULL,
  label       VARCHAR(30) NOT NULL,
  teacher_id  INT UNSIGNED NOT NULL,
  set_id      INT UNSIGNED NOT NULL,
  status      ENUM('waiting','active','ended') NOT NULL DEFAULT 'waiting',
  end_reason  ENUM('finish','teacher') NULL DEFAULT NULL,
  turn_no     SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  turn_roll   TINYINT UNSIGNED NULL DEFAULT NULL,
  last_roll   TINYINT UNSIGNED NULL DEFAULT NULL,
  turn_code   CHAR(6) NULL DEFAULT NULL,
  turn_seconds SMALLINT UNSIGNED NULL DEFAULT 120,
  turn_started_at DATETIME NULL DEFAULT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  started_at  DATETIME NULL DEFAULT NULL,
  ended_at    DATETIME NULL DEFAULT NULL,
  PRIMARY KEY (session_id),
  UNIQUE KEY uk_sessions_code (join_code),
  KEY idx_sessions_teacher_status (teacher_id, status),
  KEY idx_sessions_set (set_id),
  CONSTRAINT chk_sessions_roll CHECK (turn_roll IS NULL OR turn_roll BETWEEN 1 AND 6),
  CONSTRAINT chk_sessions_last_roll CHECK (last_roll IS NULL OR last_roll BETWEEN 1 AND 6),
  CONSTRAINT fk_sessions_teacher FOREIGN KEY (teacher_id)
    REFERENCES users (user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_sessions_set FOREIGN KEY (set_id)
    REFERENCES question_sets (set_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE session_players (
  session_player_id  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_id         INT UNSIGNED NOT NULL,
  user_id            INT UNSIGNED NOT NULL,
  token_colour       ENUM('red','blue','green','yellow') NOT NULL,
  position           TINYINT UNSIGNED NOT NULL DEFAULT 0,
  score              SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  joined_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (session_player_id),
  UNIQUE KEY uk_players_session_user (session_id, user_id),
  UNIQUE KEY uk_players_session_colour (session_id, token_colour),
  KEY idx_players_user (user_id),
  CONSTRAINT fk_players_session FOREIGN KEY (session_id)
    REFERENCES game_sessions (session_id) ON DELETE RESTRICT,
  CONSTRAINT fk_players_user FOREIGN KEY (user_id)
    REFERENCES users (user_id) ON DELETE RESTRICT,
  CONSTRAINT chk_players_position CHECK (position <= 30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE answers (
  answer_id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  session_player_id  INT UNSIGNED NOT NULL,
  question_id        INT UNSIGNED NOT NULL,
  card_no            TINYINT UNSIGNED NOT NULL,
  selected_option    ENUM('A','B','C','D') NOT NULL,
  is_correct         BOOLEAN NOT NULL,
  points_awarded     TINYINT UNSIGNED NOT NULL DEFAULT 0,
  position_before    TINYINT UNSIGNED NOT NULL,
  position_after     TINYINT UNSIGNED NOT NULL,
  answered_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (answer_id),
  UNIQUE KEY uk_answers_player_card (session_player_id, card_no),
  KEY idx_answers_question (question_id),
  KEY idx_answers_card (card_no),
  CONSTRAINT fk_answers_player FOREIGN KEY (session_player_id)
    REFERENCES session_players (session_player_id) ON DELETE RESTRICT,
  CONSTRAINT fk_answers_question FOREIGN KEY (question_id)
    REFERENCES questions (question_id) ON DELETE RESTRICT,
  CONSTRAINT fk_answers_card FOREIGN KEY (card_no)
    REFERENCES board_spaces (space_no) ON DELETE RESTRICT,
  CONSTRAINT chk_answers_positions CHECK (position_before <= 30 AND position_after <= 30)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE sessions (
  session_id  VARCHAR(128) COLLATE utf8mb4_bin NOT NULL,
  expires     INT UNSIGNED NOT NULL,
  data        MEDIUMTEXT COLLATE utf8mb4_bin,
  PRIMARY KEY (session_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
