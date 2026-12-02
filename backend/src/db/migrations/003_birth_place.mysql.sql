-- Ajout du lieu de naissance sur le profil membre
ALTER TABLE users ADD COLUMN birth_place VARCHAR(200) DEFAULT NULL AFTER birth_date;
