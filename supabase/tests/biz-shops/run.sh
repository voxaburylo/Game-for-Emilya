#!/bin/sh
# Проверка правил лавок (supabase/biz-shops.sql) на пустой локальной базе Postgres, без настоящего сервера.
# Запуск: PGHOST=/tmp/pg PGPORT=5499 PGUSER=postgres sh supabase/tests/biz-shops/run.sh
# Ожидаемо: свой участок занимается, чужой — нет; чужую лавку нельзя наполнить/опустошить;
# свою лавку нельзя купить; неверная цена — отказ; с кошельком покупка списывает монеты на сервере.
set -e
cd "$(dirname "$0")"
psql -q -c "drop database if exists biz_shops_check" -c "create database biz_shops_check"
psql -q -d biz_shops_check -f stub.sql
psql -q -d biz_shops_check -v ON_ERROR_STOP=1 -f ../../biz-shops.sql
psql -d biz_shops_check -f check.sql
