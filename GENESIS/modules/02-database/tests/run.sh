#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Always create an ephemeral, socket-only cluster. No pre-existing connection options.
unset PGHOSTADDR PGOPTIONS PGSERVICE PGSERVICEFILE PGPASSWORD PGDATABASE PGUSER
export PGHOST=$(mktemp -d /tmp/genesis02.XXXXXXXX)
export PGPORT=55432 PGUSER=localowner PGDATABASE=postgres LC_ALL=C
data="$PGHOST/db"
trap 'pg_ctl -D "$data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$PGHOST"' EXIT
initdb -U localowner -D "$data" -E UTF8 --no-locale --auth-local=trust --auth-host=reject >/dev/null
pg_ctl -D "$data" -l "$PGHOST/log" -o "-k $PGHOST -p $PGPORT -c listen_addresses='' -c jit=off" -w start >/dev/null || { cat "$PGHOST/log"; exit 1; }
sql(){ psql -XqAt -v ON_ERROR_STOP=1 "$@"; }
sql -f migrate.sql
sql -1 -f migrations/0002_rollback.sql -f migrations/0001_rollback.sql 2>/dev/null
sql -f migrate.sql -f migrate.sql
sql -c 'create role worker login in role genesis_writer;create role relay login in role genesis_relay;create role alice login in role genesis_reader;create role bob login in role genesis_reader;'
createdb fixture
base=../../../supabase
sql -d fixture -f "$base/tests/biz-shops/stub.sql" -f "$base/wallet.sql" -f "$base/biz-shops.sql" -f migrate.sql -f tests/seed.sql
sql -f tests/seed.sql
echo 'empty, rollback, retry and Supabase fixture OK'
if [[ -n ${GENESIS_DIST:-} ]]; then node tests/bridge.mjs; fi
check(){ local actual; actual=$(sql -c "$1"); [[ "$actual" == "$2" ]] || { echo "Expected $2, got $actual";exit 1; }; }
fails(){
 if "$@" >"$PGHOST/rejected" 2>&1; then echo 'Unexpected success';exit 1;fi
 grep -q 'ERROR:' "$PGHOST/rejected" || { cat "$PGHOST/rejected";exit 1; }
}
post(){
 sql -U worker -v "id=$1" -v "invoice=$2" -v "amount=$3" -v "seq=$4" -v "world=${5:-w}" -v "token=${6:-1}" -f tests/commit.sql
}
sql -d fixture -c "update genesis.identities set profile_uuid='00000000-0000-0000-0000-00000000000a' where login='alice'"
[[ $(sql -d fixture -c 'select count(*) from public.profiles') == 2 ]]
check "select count(*) from pg_tables where schemaname='genesis' and not rowsecurity" 0
[[ $(sql -U alice -c 'select world_id,actor_id,balance from genesis.accounts') == 'w|a|100' ]]
[[ $(sql -U bob -c "select count(*) from genesis.profiles") == 0 ]]
fails sql -U alice -c 'select * from genesis.events'
fails sql -U alice -c 'update genesis.accounts set balance=999'
fails sql -U worker -c 'select * from genesis.accounts'
fails sql -U alice -c "select genesis.commit_event(null,null,0,0)"
fails post denied bill 10 0 other
fails post stale bill 10 0 w 2
fails post fake bill 11 0
check 'select count(*) from genesis.outbox' 0
echo 'RLS, world, fence and amount OK'
pids=()
for i in {1..8};do post pay bill 10 0 >"$PGHOST/r$i" & pids+=("$!");done
for pid in "${pids[@]}";do wait "$pid";done
for i in {2..8};do cmp "$PGHOST/r1" "$PGHOST/r$i";done
check "select count(*) from genesis.events" 1
check "select count(*) from genesis.transfers" 1
check "select balance from genesis.accounts where world_id='w' and actor_id='a'" 90
check "select sum(balance) from genesis.accounts where world_id='w'" 100
fails post pay expensive 500 0
fails post twice bill 10 1
fails post broke expensive 500 1
check 'select count(*) from genesis.outbox' 1
check 'select count(*) from genesis.receipts' 1
check "select seq from genesis.worlds where world_id='w'" 1
check "select balance from genesis.accounts where world_id='w' and actor_id='a'" 90
echo '8 concurrent retries, deduplication and atomic rollback OK'
sql -c "insert into genesis.memories values('w','a','memo','{}',0,30,'e-pay')"
fails sql -c "insert into genesis.memories values('other','a','memo','{}',0,30,'e-pay')"
fails sql -U relay -c "select genesis.take_next('other')"
sql -U worker -c "select genesis.save_snapshot('w',1,1,'{\"id\":\"w\",\"sequence\":1,\"balances\":[90,10]}')"
fails sql -c "select genesis.archive_through('w',1)"
[[ $(sql -U relay -c "select genesis.take_next('w')->>'id'") == e-pay ]]
[[ -z $(sql -U relay -c "select genesis.take_next('w')") ]]
sql -U relay -c "select genesis.ack('w',1)"
check "select genesis.archive_through('w',1)" 1
post pay bill 10 0 >"$PGHOST/replayed";cmp "$PGHOST/r1" "$PGHOST/replayed"
sql -c "delete from genesis.permissions where resource_id='bill'"
fails post pay bill 10 0
echo 'archive, receipt replay and revocation OK'
sql -c "insert into genesis.permissions values('w','a','database.replace','needs:food',100)"
change(){ sql -U worker -v "id=$1" -v "seq=$2" -f tests/change.sql; }
change one 1 >"$PGHOST/one" 2>&1 & left=$!
change two 1 >"$PGHOST/two" 2>&1 & right=$!
won=0
if wait "$left";then won=$((won+1));fi
if wait "$right";then won=$((won+1));fi
[[ $won == 1 ]]
grep -q 'state conflict' "$PGHOST/one" "$PGHOST/two"
fails change stalecomponent 2
check "select revision from genesis.needs where world_id='w'" 1
check "select revision from genesis.worlds where world_id='w'" 2
fails sql -U worker -c "select genesis.recover('other',null,10)"
echo 'competing commands and component revision OK'
bash backup.sh backup postgres "$PGHOST/store.dump"
bash backup.sh restore recovered "$PGHOST/store.dump"
export PGDATABASE=recovered
check "select genesis.body('w',1)->>'id'" e-pay
check "select count(*) from genesis.snapshots where digest=sha256(convert_to(state::text,'UTF8'))" 1
check "select sum(balance) from genesis.accounts where world_id='w'" 100
[[ $(sql -U alice -c 'select world_id,actor_id,balance from genesis.accounts') == 'w|a|90' ]]
[[ $(sql -U worker -c "select genesis.recover('w',null,10)#>>'{events,0,sequence}'") == 2 ]]
[[ $(sql -U worker -c "select genesis.recover('w',null,10)#>>'{snapshot,sequence}'") == 1 ]]
[[ $(sql -U worker -c "select genesis.recover('w',0,1)#>>'{events,0,id}'") == e-pay ]]
echo 'restore with RLS and archive OK'
printf 'corrupt' >> "$PGHOST/store.dump"
if bash backup.sh restore corrupted "$PGHOST/store.dump";then exit 1;fi
check "select count(*) from pg_database where datname='corrupted'" 0
echo 'corrupt backup rejected before database creation OK'
