import { query } from "@/lib/db/pool";

export interface Testimonial {
  id: string;
  title: string;
  description: string;
  author: string;
  company: string;
  is_active: boolean;
  created_at: string;
}

export async function AllTestimonials(): Promise<Testimonial[]> {
  return query<Testimonial>(
    `select id, title, description, author, company, is_active, created_at
     from public.testimonials
     where is_active = true
     order by created_at desc`,
  );
}
