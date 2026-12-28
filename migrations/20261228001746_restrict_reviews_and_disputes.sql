-- SEG-05 y SEG-07 · fase 2 (requiere el frontend nuevo publicado).

-- Las reseñas se envían con submit_review.
revoke all on public.reviews from anon, authenticated;
grant select on public.reviews to anon, authenticated;
drop policy "reviews_insert_author" on public.reviews;

-- Las disputas se abren con open_dispute y se resuelven con resolve_dispute.
revoke all on public.disputes from anon, authenticated;
grant select on public.disputes to authenticated;
drop policy "disputes_insert_owner" on public.disputes;
drop policy "disputes_update_admin" on public.disputes;
