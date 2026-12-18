import {count, increment} from './counter.mjs';
export function read() { return count; }
export function next() { increment(); return count; }
