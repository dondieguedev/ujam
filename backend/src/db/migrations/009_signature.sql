-- Signature et cachet de l'utilisateur pour les documents officiels
ALTER TABLE users ADD COLUMN signature_file_id uuid REFERENCES files(id);
ALTER TABLE users ADD COLUMN stamp_file_id     uuid REFERENCES files(id);
