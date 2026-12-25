// utils/validation.js
// Central Zod (JavaScript, no TS) schemas used by React Hook Form across the app.

import { z } from 'zod';
import { passwordProblem } from '@/utils/passwordPolicy';

// Max lengths stop oversized or junk submissions on this public (no sign-in) form.
export const teacherBookingSchema = z.object({
  teacherName: z.string().trim().min(2, 'Enter the teacher\'s full name').max(80, 'Name is too long'),
  department: z.string().trim().min(2, 'Enter a department').max(80, 'Department is too long'),
  email: z.string().trim().email('Enter a valid email address').max(120, 'Email is too long'),
  phoneNumber: z
    .string()
    .trim()
    .min(10, 'Enter a valid phone number')
    .max(20, 'Enter a valid phone number')
    .regex(/^[+\d][\d\s()-]+$/, 'Enter a valid phone number'),
  item: z.enum(['projector', 'computer_lab'], {
    errorMap: () => ({ message: 'Select a resource' }),
  }),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select a date'),
  time: z.string().min(1, 'Select a time, including AM or PM').max(20, 'Select a valid time'),
  purpose: z.string().trim().min(5, 'Briefly describe the purpose').max(500, 'Keep the purpose under 500 characters'),
  duration: z.string().trim().min(1, 'Enter the expected duration').max(40, 'Keep the duration short'),
});

export const patronSignupSchema = z
  .object({
    patronName: z
      .string()
      .trim()
      .min(3, 'Enter your full name')
      .max(80, 'Name is too long')
      .regex(/^[\p{L}][\p{L}\s.'-]*$/u, 'Use letters only (spaces, hyphens and apostrophes are fine)')
      .refine((v) => v.split(/\s+/).length >= 2, 'Enter your first and last name'),
    clubName: z.string().trim().min(2, 'Enter the club name'),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(1, 'Choose a password'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
    remember: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    // Must meet every rule in utils/passwordPolicy.js (not just a length)
    const problem = passwordProblem(data.password, { email: data.email, clubName: data.clubName, name: data.patronName });
    if (problem) ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem, path: ['password'] });
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Passwords do not match', path: ['confirmPassword'] });
    }
  });

export const patronLoginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address'),
  password: z.string().min(1, 'Enter your password'),
  remember: z.boolean().optional(),
});

export const bookResourceSchema = z.object({
  functionName: z.string().min(2, 'Enter the function name'),
  functionDate: z.string().min(1, 'Select a function date'),
  venue: z.string().min(2, 'Enter a venue'),
  purpose: z.string().min(5, 'Describe the purpose of the function'),
  expectedStudents: z.coerce.number().int().positive('Enter the expected number of students'),
  resources: z
    .array(z.enum(['projector', 'bus', 'computer_lab']))
    .min(1, 'Select at least one resource'),
  quantity: z.coerce.number().int().positive('Enter a quantity'),
  specialRequirements: z.string().optional(),
  // The day the students come back (same day = a one-day function).
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Select the return date'),
}).superRefine((v, ctx) => {
  const days = tripDays(v.functionDate, v.returnDate);
  if (days === null) return;
  if (days < 1) ctx.addIssue({ code: 'custom', path: ['returnDate'], message: 'The return date can’t be before the function date.' });
  else if (days > MAX_TRIP_DAYS) ctx.addIssue({ code: 'custom', path: ['returnDate'], message: `A function can last at most ${MAX_TRIP_DAYS} days.` });
});

export const MAX_TRIP_DAYS = 60;

/** Days away, counting both the departure and the return day (16th → 16th = 1). Null if a date is missing. */
export function tripDays(from, to) {
  const a = Date.parse(`${String(from || '').slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${String(to || '').slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86400000) + 1;
}

export const requisitionSchema = z.object({
  needsBus: z.boolean().optional(),
  needsFood: z.boolean().optional(),
  needsWater: z.boolean().optional(),
  needsProjector: z.boolean().optional(),
  needsComputerLab: z.boolean().optional(),
  needsSoundSystem: z.boolean().optional(),
  needsMicrophone: z.boolean().optional(),
  needsOther: z.boolean().optional(),
  otherDescription: z.string().optional(),
  requirementsDescription: z.string().min(5, 'Describe what you need'),
  estimatedStudents: z.coerce.number().int().positive('Enter an estimate'),
  departureTime: z.string().min(1, 'Enter a departure time'),
  returnTime: z.string().min(1, 'Enter a return time'),
  specialNotes: z.string().optional(),
});

/**
 * The Three-Day Rule: a club function must be booked at least 3 full days
 * before the function date. Returns { valid, message }.
 */
export function validateThreeDayRule(functionDateStr) {
  if (!functionDateStr) return { valid: true, message: '' };

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const functionDate = new Date(functionDateStr);
  functionDate.setHours(0, 0, 0, 0);

  const diffDays = Math.round((functionDate - today) / (1000 * 60 * 60 * 24));

  if (diffDays < 3) {
    return {
      valid: false,
      message: 'Too late. Bookings must be made at least three days before the function date.',
    };
  }

  return { valid: true, message: '' };
}
