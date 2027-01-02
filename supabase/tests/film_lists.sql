-- Checks 20270104090000_film_lists.sql on a scratch database (scripts/test-auth-functions.sh): saving, limits, whose list it
-- is, films that aren't out yet, joining two films, and deleting an account.
\set ON_ERROR_STOP 1
insert into public.users (id, email) values ('00000000-0000-4000-8000-0000000000a1', 'a@example.com'), ('00000000-0000-4000-8000-0000000000b2', 'b@example.com');
insert into public.movies (id, title) values (1, 'One'), (2, 'Two'), (3, 'Three'), (1000001, 'Two again');
do $$
declare
  a uuid := '00000000-0000-4000-8000-0000000000a1';
  b uuid := '00000000-0000-4000-8000-0000000000b2';
begin
  assert public.save_film_list(a, 'AAAA2222', 'Mine', array[1, 1000001, 3], array[3, 2], true, 2) = 'saved', 'a new list';
  assert (select array_agg(movie_id) from public.film_list_waits) = array[3], 'only a film on the list waits';
  assert public.save_film_list(b, 'AAAA2222', 'Theirs', array[1], '{}', true, 2) = 'taken', 'a code somebody has';
  assert public.save_film_list(b, 'AAAA2222', 'Theirs', array[1], '{}', false, 2) = 'gone', 'somebody else''s list';
  assert (select title from public.film_lists) = 'Mine', 'unchanged';
  assert public.save_film_list(a, 'BBBB2222', 'Second', array[1], '{}', true, 2) = 'saved', 'a second list';
  assert public.save_film_list(a, 'CCCC2222', 'Third', array[1], '{}', true, 2) = 'full', 'no more than the most';

  update public.film_list_waits set out_at = '2027-01-01';
  assert public.save_film_list(a, 'AAAA2222', 'Mine', array[3, 1, 1000001], array[3, 1000001], false, 2) = 'saved', 'a changed order';
  assert (select movie_ids from public.film_lists where code = 'AAAA2222') = array[3, 1, 1000001], 'the new order';
  assert (select out_at is not null from public.film_list_waits where movie_id = 3), 'told once, not again after a change';

  perform public.merge_films_and_lists(1000001, 2);
  assert (select movie_ids from public.film_lists where code = 'AAAA2222') = array[3, 1, 2], 'the film that stays takes the place';
  assert (select array_agg(movie_id order by movie_id) from public.film_list_waits) = array[2, 3], 'and waits in its place';
  begin
    perform public.merge_films_and_lists(1, 2);
    assert false, 'a film of the catalog must stay';
  exception when invalid_parameter_value then null;
  end;
  assert (select movie_ids from public.film_lists where code = 'AAAA2222') = array[3, 1, 2], 'a refused join changes no list';

  assert public.save_film_list(a, 'AAAA2222', 'Mine', array[1], '{}', false, 2) = 'saved', 'films taken out';
  assert not exists (select 1 from public.film_list_waits), 'a film that was taken out doesn''t wait';
  assert not has_table_privilege('anon', 'public.film_lists', 'select') and not has_table_privilege('authenticated', 'public.film_list_waits', 'select'), 'only the server reads lists';
  assert not has_function_privilege('anon', 'public.save_film_list(uuid, text, text, integer[], integer[], boolean, integer)', 'execute'), 'only the server saves lists';

  delete from public.users where id = a;
  assert not exists (select 1 from public.film_lists), 'an account takes its lists with it';
end $$;
select 'film list checks passed';
