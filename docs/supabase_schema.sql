-- Ejecuta este SQL en el SQL Editor de tu proyecto Supabase
create table if not exists demanda_agua (
  fecha date primary key,
  demanda_m3 numeric not null,
  temp_c numeric not null,
  lluvia_mm numeric not null,
  feriado int not null default 0
);

create table if not exists pronosticos (
  id bigint generated always as identity primary key,
  fecha date not null,
  demanda_pred_m3 numeric not null,
  temp_c numeric,
  lluvia_mm numeric,
  feriado int,
  motor text,
  creado_en timestamptz default now()
);
