do $$ begin
 if (select count(*) from public.journeys where catalogue_position between 1 and 22)<>22 then raise exception 'journey count'; end if;
 if (select sum(duration_days) from public.journeys where catalogue_position between 1 and 22)<>185 then raise exception 'journey days'; end if;
 if (select count(*) from public.journey_steps s join public.journeys j on j.id=s.journey_id where j.catalogue_position between 1 and 22)<>185 then raise exception 'step count'; end if;
 if exists(select from public.journeys where catalogue_position between 1 and 22 and safety_level='human_review' and status='published') then raise exception 'sensitive published'; end if;
 if exists(select from public.journey_steps s join public.journeys j on j.id=s.journey_id where j.catalogue_position between 1 and 22 and (s.opening is null or jsonb_array_length(s.reflection_questions)<>3 or s.practice is null or s.prayer is null)) then raise exception 'day structure'; end if;
end $$;
