-- Décret de nomination lié à un mandat
ALTER TABLE mandates ADD COLUMN decree_file_id uuid REFERENCES files(id);
ALTER TABLE mandates ADD COLUMN decree_number  text;
ALTER TABLE mandates ADD COLUMN decree_date    date;
ALTER TABLE mandates ADD COLUMN decree_article_id uuid REFERENCES articles(id);
