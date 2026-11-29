alter table articles add column territory_id uuid references territories(id);
create index articles_pub_ix on articles(status, published_at desc);
create index articles_country_ix on articles(country_id, category);
