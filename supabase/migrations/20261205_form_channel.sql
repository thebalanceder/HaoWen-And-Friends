-- Google Form CSV import: allow channel 'form' on customers and messages. Run once on the live Supabase (SQL editor).
alter table customers drop constraint if exists customers_channel_check;
alter table customers add constraint customers_channel_check
  check (channel in ('paste','screenshot','export','simulator','telegram','form'));
alter table messages drop constraint if exists messages_channel_check;
alter table messages add constraint messages_channel_check
  check (channel in ('paste','screenshot','export','simulator','telegram','form'));
