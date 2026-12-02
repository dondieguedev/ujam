-- Ajout du lieu de naissance sur le profil membre
ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_place TEXT DEFAULT NULL;
