import { z } from 'zod';

/** A web address people can safely be sent to or shown a link for: http or https only (never javascript: or data:). */
export const webUrl = (max = 400) => z.string().max(max).url().refine((u) => /^https?:\/\//i.test(u), { message: 'must start with http:// or https://' });
