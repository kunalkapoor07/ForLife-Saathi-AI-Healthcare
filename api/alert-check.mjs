// Runs when an urgent message has waited too long. Only Vercel's queue can call it (vercel.json).
import { alertCheck } from '../dist/index.mjs';

export const POST = alertCheck;
