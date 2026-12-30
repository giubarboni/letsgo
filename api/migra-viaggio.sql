-- Una volta sola sul database in uso (30/12/2026): nome del viaggio, viaggiatori, quote delle cose già pagate. Non cancella niente.
ALTER TABLE viaggio ADD COLUMN nome;
ALTER TABLE alloggi ADD COLUMN persone DEFAULT '';
ALTER TABLE auto ADD COLUMN persone DEFAULT '';
CREATE TABLE viaggiatori (id INTEGER PRIMARY KEY, nome UNIQUE, uscito INTEGER DEFAULT 0);
INSERT INTO viaggiatori (nome) VALUES ('Giulio'), ('Elena'), ('Giada'), ('Lollo');
UPDATE viaggio SET nome = 'Marocco 2027';
