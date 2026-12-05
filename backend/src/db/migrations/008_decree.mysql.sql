-- Décret de nomination lié à un mandat
ALTER TABLE mandates ADD COLUMN decree_file_id    CHAR(36)     NULL REFERENCES files(id);
ALTER TABLE mandates ADD COLUMN decree_number     VARCHAR(80)  NULL;
ALTER TABLE mandates ADD COLUMN decree_date       DATE         NULL;
ALTER TABLE mandates ADD COLUMN decree_article_id CHAR(36)     NULL REFERENCES articles(id);
